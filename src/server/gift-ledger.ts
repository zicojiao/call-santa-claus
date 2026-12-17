import { GIFT_CONFIG, dayNumber, giftSeason } from "../lib/gift-config";
import { giftProblems, normalizeGift, type Gift } from "../lib/gift";

/**
 * Gift accounting in D1. Rows hold ids, limits, status and, while the link is valid, the gift
 * content behind its short link. Every limit is enforced by a single conditional statement so
 * concurrent requests cannot overspend.
 */
type Config = { [K in keyof typeof GIFT_CONFIG]: number };
export type GiftRow = {
  id: string; user_id: string; season: number; created_day: number; expires_day: number; script_hash: string; content_hash: string | null;
  live_completed: number; voice_ready: number; live_seconds_left: number; live_lock: string | null; live_lock_until: number | null;
  opened_at: number | null; greeting_played_at: number | null; called_at: number | null; created_at: number;
  short_id: string | null; content: string | null; deleted_at: number | null;
};
/** What the sender's own list shows. Names come from the stored content while the link is valid. */
export type GiftStatus = {
  id: string; created: number; expiresDay: number; liveSecondsLeft: number; voiceReady: boolean;
  opened: boolean; greetingPlayed: boolean; called: boolean;
  shortId?: string; name?: string; from?: string; relation?: string; lang?: string;
  topic?: Gift["topic"]; occasion?: Gift["occasion"]; detail?: string;
};

export function statusOf(row: GiftRow): GiftStatus {
  const content = row.content && row.expires_day >= dayNumber() ? parseContent(row.content) : null;
  return { id: row.id, created: row.created_at, expiresDay: row.expires_day, liveSecondsLeft: row.live_seconds_left, voiceReady: !!row.voice_ready,
    opened: !!row.opened_at, greetingPlayed: !!row.greeting_played_at, called: !!row.called_at,
    ...(row.short_id && content ? { shortId: row.short_id, name: content.name, from: content.from, relation: content.relation || undefined, lang: content.lang,
      topic: content.topic, occasion: content.occasion, detail: content.detail } : {}) };
}

/** Stored gift content. Validated again on every read; anything malformed reads as missing. */
export function parseContent(value: string): Gift | null {
  try {
    const data = JSON.parse(value) as Record<string, unknown>;
    const gift = normalizeGift(data);
    return data.lang === gift.lang && data.topic === gift.topic && data.occasion === gift.occasion && !giftProblems(gift).length ? gift : null;
  } catch { return null; }
}
export const storedContent = (gift: Gift) => JSON.stringify({ name: gift.name, from: gift.from, relation: gift.relation || undefined, topic: gift.topic, detail: gift.detail || undefined, occasion: gift.occasion, lang: gift.lang });

async function ensureDay(db: D1Database, day: number) {
  await db.prepare("INSERT INTO gift_daily (day, voice, live_seconds) VALUES (?1, 0, 0) ON CONFLICT(day) DO NOTHING").bind(day).run();
}

// 查询余额与创建礼物共用规则；创建时在同一条 SQL 中检查，避免并发超发。
const remainingSql = (user: string, free: string) => `${free}
  + (SELECT COALESCE(SUM(extra_links), 0) FROM gift_review_grant WHERE user_id = ${user})
  - (SELECT COALESCE(SUM(allowance_cost), 0) FROM gift WHERE user_id = ${user})`;

export async function senderAllowance(db: D1Database, userId: string) {
  const row = await db.prepare(`SELECT MAX(0, ${remainingSql("?1", "?2")}) AS remaining`)
    .bind(userId, GIFT_CONFIG.freeLinksPerAccount).first<{ remaining: number }>();
  return { remaining: row!.remaining, today: row!.remaining, season: row!.remaining };
}

export async function createGiftRow(db: D1Database, input: { id: string; userId: string; scriptHash: string; contentHash: string; requestId?: string; shortId: string; content: string; sourceGiftId?: string | null; qa?: boolean }, now = Date.now(), config: Config = GIFT_CONFIG): Promise<"created" | "account" | "collision"> {
  const season = giftSeason(now), day = dayNumber(now);
  let result: D1Result;
  try {
    result = await db.prepare(`INSERT INTO gift (id, user_id, season, created_day, expires_day, script_hash, live_seconds_left, created_at, content_hash, request_id, short_id, content, source_gift_id, qa)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?10, ?11, ?12, ?13, ?14, ?15
      WHERE ${remainingSql("?2", "?9")} > 0
      ON CONFLICT(user_id, request_id) DO NOTHING`)
      .bind(input.id, input.userId, season, day, day + config.linkDays, input.scriptHash, config.linkLiveSeconds, now, config.freeLinksPerAccount,
        input.contentHash, input.requestId ?? null, input.shortId, input.content, input.sourceGiftId ?? null, input.qa ? 1 : 0).run();
  } catch (error) {
    // The code belongs to an existing gift or was reserved by a gift since erased.
    if (/UNIQUE constraint failed: (?:gift\.short_id|gift_code_reservation\.code)\b/.test(String(error))) return "collision";
    throw error;
  }
  if (result.meta.changes) return "created";
  return "account";
}

/**
 * The gift a new sender came from, when it is another sender's real gift. Only its id is kept,
 * on the new row, for the share coefficient; it is never returned to anyone.
 */
export async function viralSource(db: D1Database, sourceGift: string, userId: string) {
  const row = await db.prepare("SELECT user_id FROM gift WHERE id = ?1 AND deleted_at IS NULL").bind(sourceGift).first<{ user_id: string }>();
  return row && row.user_id !== userId ? sourceGift : null;
}

export async function giftRow(db: D1Database, id: string) {
  return db.prepare("SELECT * FROM gift WHERE id = ?1").bind(id).first<GiftRow>();
}

/** Count one greeting synthesis against today's site-wide limit. */
export async function releaseGlobalVoice(db: D1Database, now = Date.now()) {
  await db.prepare("UPDATE gift_daily SET voice = MAX(0, voice - 1) WHERE day = ?1").bind(dayNumber(now)).run();
}
export async function reserveGlobalVoice(db: D1Database, now = Date.now(), config: Config = GIFT_CONFIG) {
  const day = dayNumber(now);
  await ensureDay(db, day);
  const result = await db.prepare("UPDATE gift_daily SET voice = voice + 1 WHERE day = ?1 AND voice < ?2").bind(day, config.globalDailyVoice).run();
  return result.meta.changes > 0;
}
/** Whether today's site-wide gift live minutes still allow a link-funded call. */
export async function globalLiveAvailable(db: D1Database, now = Date.now(), config: Config = GIFT_CONFIG) {
  const row = await db.prepare("SELECT live_seconds, voice FROM gift_daily WHERE day = ?1").bind(dayNumber(now)).first<{ live_seconds: number; voice: number }>();
  return (row?.voice ?? 0) < config.globalDailyVoice && (row?.live_seconds ?? 0) + config.linkMinimumSeconds <= config.globalDailyLiveMinutes * 60;
}

export const markVoiceReady = (db: D1Database, id: string) => db.prepare("UPDATE gift SET voice_ready = 1 WHERE id = ?1").bind(id).run();
/** Status flags are set once; repeated opens do not change them. */
export async function markGift(db: D1Database, id: string, field: "opened_at" | "greeting_played_at" | "called_at", now = Date.now()) {
  await db.prepare(`UPDATE gift SET ${field} = COALESCE(${field}, ?2) WHERE id = ?1`).bind(id, now).run();
}

export type LiveReservation = { giftId: string; lock: string; seconds: number; day: number };
/**
 * Reserve the link's remaining live seconds for one call. Only one call per link at a time;
 * a stale lock (crashed call) expires after the call could have ended.
 */
export async function reserveGiftLive(db: D1Database, giftId: string, maxSeconds: number, now = Date.now(), config: Config = GIFT_CONFIG): Promise<LiveReservation | "empty" | "busy" | "capacity" | "expired" | "completed"> {
  const lock = crypto.randomUUID(), day = dayNumber(now);
  const gift = await giftRow(db, giftId);
  if (!gift || gift.deleted_at) return "empty";
  if (gift.expires_day < day) return "expired";
  if (gift.live_completed) return "completed";
  if (gift.live_lock && (gift.live_lock_until ?? 0) >= now) return "busy";
  if (gift.live_seconds_left < config.linkMinimumSeconds) return "empty";
  await ensureDay(db, day);
  const daily = await db.prepare("SELECT live_seconds FROM gift_daily WHERE day = ?1").bind(day).first<{ live_seconds: number }>();
  const cap = config.globalDailyLiveMinutes * 60;
  const seconds = Math.min(gift.live_seconds_left, maxSeconds, cap - (daily?.live_seconds ?? 0));
  if (seconds < config.linkMinimumSeconds) return "capacity";
  const [claim] = await db.batch([
    db.prepare(`UPDATE gift SET live_lock = ?2, live_lock_until = ?3, live_seconds_left = live_seconds_left - ?4
      WHERE id = ?1 AND live_completed = 0 AND deleted_at IS NULL AND live_seconds_left >= ?4 AND expires_day >= ?5 AND (live_lock IS NULL OR live_lock_until < ?6)
      AND (SELECT voice FROM gift_daily WHERE day = ?5) < ?8
      AND (SELECT live_seconds FROM gift_daily WHERE day = ?5) + ?4 <= ?7`)
      .bind(giftId, lock, now + (seconds + 120) * 1000, seconds, day, now, cap, config.globalDailyVoice),
    db.prepare(`UPDATE gift_daily SET live_seconds = live_seconds + ?2 WHERE day = ?1
      AND EXISTS (SELECT 1 FROM gift WHERE id = ?3 AND live_lock = ?4)`).bind(day, seconds, giftId, lock),
  ]);
  if (!claim.meta.changes && (await giftRow(db, giftId))?.live_completed) return "completed";
  if (!claim.meta.changes) return await globalLiveAvailable(db, now, config) ? "busy" : "capacity";
  return { giftId, lock, seconds, day };
}

export type SettledCall = {
  id: string; giftId?: string; started: number; connected?: number; ended: number;
  seconds: number; endReason: string; firstAudio: boolean; exchanged: boolean; qa: boolean;
};

export function callReceiptStatement(db: D1Database, call: SettledCall) {
  return db.prepare(`INSERT INTO call_receipt (id, gift_id, started_at, connected_at, ended_at, seconds, end_reason, first_audio, exchanged, qa)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10) ON CONFLICT(id) DO NOTHING`)
    .bind(call.id, call.giftId ?? null, call.started, call.connected ?? null, call.ended, call.seconds,
      call.endReason, Number(call.firstAudio), Number(call.exchanged), Number(call.qa));
}

export const giftCallState = (db: D1Database, id: string) => db.prepare(`SELECT
    gift.live_seconds_left, gift.live_lock, gift.live_lock_until, gift.called_at, gift.greeting_played_at, gift.voice_ready,
    MIN(receipt.started_at) AS first_started, MAX(receipt.first_audio) AS heard, MAX(receipt.exchanged) AS exchanged
  FROM gift LEFT JOIN call_receipt AS receipt ON receipt.gift_id = gift.id
  WHERE gift.id = ?1 AND gift.deleted_at IS NULL GROUP BY gift.id`).bind(id).first<
    Pick<GiftRow, "live_seconds_left" | "live_lock" | "live_lock_until" | "called_at" | "greeting_played_at" | "voice_ready"> &
    { first_started: number | null; heard: number | null; exchanged: number | null }
  >();

/**
 * Charge the seconds actually used to the link, release the lock and return unused global time.
 * Idempotent: a retried settlement finds the lock already released and changes nothing.
 */
export async function settleGiftLive(db: D1Database, reservation: LiveReservation, usedSeconds: number, now = Date.now(), call?: SettledCall) {
  const used = Math.max(0, Math.min(reservation.seconds, Math.round(usedSeconds)));
  const refund = reservation.seconds - used;
  await db.batch([
    ...(call ? [callReceiptStatement(db, call)] : []),
    db.prepare(`UPDATE gift_daily SET live_seconds = MAX(0, live_seconds - ?2) WHERE day = ?1
      AND EXISTS (SELECT 1 FROM gift WHERE id = ?3 AND live_lock = ?4)`).bind(reservation.day, refund, reservation.giftId, reservation.lock),
    db.prepare(`UPDATE gift SET live_seconds_left = live_seconds_left + ?3, live_lock = NULL, live_lock_until = NULL,
      called_at = CASE WHEN ?4 > 0 THEN COALESCE(called_at, ?5) ELSE called_at END WHERE id = ?1 AND live_lock = ?2`)
      .bind(reservation.giftId, reservation.lock, refund, used, now),
  ]);
}

export async function listGifts(db: D1Database, userId: string) {
  const rows = await db.prepare("SELECT * FROM gift WHERE user_id = ?1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 50").bind(userId).all<GiftRow>();
  return rows.results.map(statusOf);
}

export const giftByShortId = (db: D1Database, shortId: string) => db.prepare("SELECT * FROM gift WHERE short_id = ?1").bind(shortId).first<GiftRow>();

/**
 * The sender deletes a gift: its content is erased, the link stops working and its remaining live
 * time is cancelled. The row stays so the season limit still counts it.
 */
export async function deleteGiftContent(db: D1Database, userId: string, id: string, now = Date.now()) {
  const result = await db.prepare("UPDATE gift SET content = NULL, deleted_at = ?3, live_seconds_left = 0 WHERE id = ?1 AND user_id = ?2 AND deleted_at IS NULL")
    .bind(id, userId, now).run();
  return result.meta.changes > 0;
}

/** Erase the content of every expired link. Runs daily (cron) and is safe to repeat. */
export async function purgeExpiredContent(db: D1Database, now = Date.now()) {
  const result = await db.prepare("UPDATE gift SET content = NULL WHERE content IS NOT NULL AND expires_day < ?1").bind(dayNumber(now)).run();
  return result.meta.changes;
}
