import { readSmallJson } from "./gift";
import { senderAllowance } from "./gift-ledger";
import { sendFeishuCard } from "./feishu";

type Env = { DB: D1Database; GIFT_REVIEW_WEBHOOK?: string };
const day = 86400000;
export const reviewLifetime = 7 * day;
const invalid = () => Response.json({ errorKey: "gift.review.invalid" }, { status: 400 });
const unavailable = () => Response.json({ errorKey: "common.somethingWentWrongPleaseTryAgain" }, { status: 503 });

export async function submitGiftReview(request: Request, env: Env, user: { id: string; email: string }) {
  if (!env.GIFT_REVIEW_WEBHOOK) return unavailable();
  const body = await readSmallJson(request, 12288) as { requestId?: string; url?: string; image?: string } | null;
  if (!body || typeof body.requestId !== "string" || !/^[a-f0-9-]{36}$/.test(body.requestId)) return invalid();
  if (typeof body.url !== "string" || body.url.length > 2048 || (body.image !== undefined && body.image !== "")) return invalid();
  const url = body.url.trim();
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || /\s/.test(url)) return invalid();
  } catch { return invalid(); }
  const now = Date.now(), id = crypto.randomUUID();
  const prior = await env.DB.prepare("SELECT delivered FROM gift_review_submission WHERE user_id=? AND request_id=?")
    .bind(user.id, body.requestId).first<{ delivered: number }>();
  if (prior) return prior.delivered ? Response.json({ ok: true }) : unavailable();
  if ((await senderAllowance(env.DB, user.id)).remaining > 0) return invalid();
  const inserted = await env.DB.prepare(`INSERT INTO gift_review_submission(id,user_id,request_id,post_url,created_at)
    SELECT ?1,?2,?3,?4,?5 WHERE (SELECT COUNT(*) FROM gift_review_submission WHERE user_id=?2 AND created_at>?6)<3
    ON CONFLICT(user_id,request_id) DO NOTHING`)
    .bind(id,user.id,body.requestId,url,now,now-day).run();
  if (!inserted.meta.changes) return Response.json({ errorKey: "gift.errors.tooMany" }, { status: 429 });
  const lines = ["圣诞祝福 · 人工提额申请", "核对祝福视频及画面中的 #agora，通过后发放 3 个祝福链接。儿童反应镜头可选。审核结束后，请将结果邮件发送至下方注册邮箱。", "注册邮箱：" + user.email, "申请编号：" + body.requestId];
  lines.push("社媒帖子：" + url);
  const ok = await sendFeishuCard(env.GIFT_REVIEW_WEBHOOK, { msg_type: "text", content: { text: lines.join("\n") } }, { event: "gift_review" });
  if (!ok) {
    await env.DB.prepare("DELETE FROM gift_review_submission WHERE id=?").bind(id).run();
    return unavailable();
  }
  await env.DB.prepare("UPDATE gift_review_submission SET delivered=1 WHERE id=?").bind(id).run();
  return Response.json({ ok: true });
}

export async function reviewScreenshot(db: D1Database, id: string) {
  const row = await db.prepare("SELECT screenshot FROM gift_review_submission WHERE id=? AND created_at>? AND screenshot IS NOT NULL")
    .bind(id,Date.now()-reviewLifetime).first<{ screenshot: ArrayBuffer | number[] }>();
  const data = Array.isArray(row?.screenshot) ? new Uint8Array(row.screenshot) : row?.screenshot;
  return data ? new Response(data, { headers: { "Content-Type": "image/jpeg", "Content-Security-Policy": "default-src 'none'; sandbox", "Referrer-Policy": "no-referrer" } }) : new Response(null, { status: 404 });
}
