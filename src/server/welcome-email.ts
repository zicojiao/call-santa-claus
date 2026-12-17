import { resolveLocale, LOCALE_COOKIE, type UiLocale } from "../i18n";
import { site } from "../lib/site";
import { welcomeMessage } from "./welcome-template";

type WelcomeEnv = { DB: D1Database; RESEND_API_KEY?: string; EMAIL_FROM?: string };
type Job = { user_id: string; locale: UiLocale; email: string; attempts: number };
const minute = 60_000;

export async function queueWelcomeEmail(db: D1Database, userId: string, headers?: Headers) {
  const cookie = headers?.get("cookie")?.split(";").map(value => value.trim()).find(value => value.startsWith(LOCALE_COOKIE + "="));
  const locale = resolveLocale(cookie?.slice(LOCALE_COOKIE.length + 1), headers?.get("accept-language"));
  await db.prepare("INSERT INTO welcome_email(user_id, locale, next_attempt) VALUES (?, ?, ?) ON CONFLICT(user_id) DO NOTHING")
    .bind(userId, locale, Date.now()).run();
}

export async function deliverWelcomeEmails(env: WelcomeEnv, fetcher: typeof fetch = fetch) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) throw new Error("Missing Resend configuration");
  const now = Date.now();
  const { results } = await env.DB.prepare(`SELECT w.user_id, w.locale, w.attempts, u.email
    FROM welcome_email w JOIN user u ON u.id=w.user_id
    WHERE w.next_attempt <= ? AND u.email_verified=1 ORDER BY w.next_attempt LIMIT 12`).bind(now).all<Job>();
  for (const job of results) {
    // 领取后延迟重试，Resend 的幂等键有效期为 24 小时。
    const attempt = job.attempts + 1;
    const lease = now + Math.min(60, 5 * attempt) * minute;
    const claim = await env.DB.prepare(`UPDATE welcome_email SET attempts=?, next_attempt=?, first_attempt=COALESCE(first_attempt, ?)
      WHERE user_id=? AND attempts=? AND next_attempt <= ? AND (first_attempt IS NULL OR first_attempt > ?)`)
      .bind(attempt, lease, now, job.user_id, job.attempts, now, now - 23 * 60 * minute).run();
    if (!claim.meta.changes) {
      await env.DB.prepare("UPDATE welcome_email SET next_attempt=NULL WHERE user_id=? AND first_attempt <= ? AND next_attempt <= ?")
        .bind(job.user_id, now - 23 * 60 * minute, now).run();
      continue;
    }
    let status = 0;
    try {
      const message = await welcomeMessage(job.locale);
      const response = await fetcher("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": "welcome-v1/" + job.user_id },
        body: JSON.stringify({ ...message, from: env.EMAIL_FROM, reply_to: site.contactEmail,
          to: [job.email], tags: [{ name: "category", value: "account_welcome" }] }),
        signal: AbortSignal.timeout(10_000),
      });
      status = response.status;
    } catch { /* 网络失败时保留任务，等待下次投递。 */ }
    const accepted = status >= 200 && status < 300;
    const retry = !status || [408, 409, 429].includes(status) || status >= 500;
    await env.DB.prepare("UPDATE welcome_email SET sent_at=?, last_status=?, next_attempt=? WHERE user_id=? AND attempts=?")
      .bind(accepted ? Date.now() : null, status, retry ? lease : null, job.user_id, attempt).run();
    if (status === 429) break;
  }
}
