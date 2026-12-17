import { fixedT, loadLocaleResources } from "../i18n";
import { splitLocalePath } from "../lib/locale-path";

/** Sender address for sign-in links. Mail goes through Resend; content is sign-in only. */
export const LOGIN_FROM = "Call Santa Claus <login@example.com>";
export const MAGIC_LINK_SECONDS = 15 * 60;

const escape = (value: string) => value.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/** The email language follows the page the sender signed in from (the callback URL). */
export function emailLocale(magicUrl: string) {
  try {
    const callback = new URL(magicUrl).searchParams.get("callbackURL") ?? "/";
    return splitLocalePath(new URL(callback, "https://example.invalid").pathname).locale;
  } catch { return "en" as const; }
}

export async function loginEmail(magicUrl: string) {
  const locale = emailLocale(magicUrl);
  const t = fixedT(locale, await loadLocaleResources(locale));
  const minutes = MAGIC_LINK_SECONDS / 60;
  const subject = t("gift.email.subject");
  const text = `${t("gift.email.body", { minutes })}\n\n${magicUrl}\n\n${t("gift.email.ignore")}`;
  const html = `<!doctype html><html lang="${locale}"><body style="margin:0;padding:24px;background:#fbf7eb;font-family:system-ui,sans-serif;color:#123d2f">
<div style="max-width:480px;margin:0 auto;background:#fffdf5;border:1px solid #e5dfcf;border-radius:16px;padding:24px">
<h1 style="font-size:20px;margin:0 0 12px">${escape(t("gift.email.heading"))}</h1>
<p style="font-size:15px;line-height:1.6;margin:0 0 20px">${escape(t("gift.email.body", { minutes }))}</p>
<p style="margin:0 0 20px"><a href="${escape(magicUrl)}" style="display:inline-block;background:#a5253b;color:#fff8ee;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:9px">${escape(t("gift.email.button"))}</a></p>
<p style="font-size:12px;line-height:1.6;color:#596950;margin:0">${escape(t("gift.email.ignore"))}</p>
</div></body></html>`;
  return { subject, text, html };
}

export async function sendLoginEmail(apiKey: string, to: string, magicUrl: string, fetcher: typeof fetch = fetch, from = LOGIN_FROM) {
  const { subject, text, html } = await loginEmail(magicUrl);
  const response = await fetcher("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, text, html }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`login email failed: ${response.status}`);
}
