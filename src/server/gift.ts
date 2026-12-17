import { fixedT, loadLocaleResources } from "../i18n";
import { GIFT_VOICE_LANGUAGES, encodeGift, giftProblems, giftScript, normalizeGift, parseGiftToken, toBase64Url, type Gift, type Translate } from "../lib/gift";
import { GIFT_CONFIG, GIFT_VIDEO_FILENAME, dayNumber } from "../lib/gift-config";
import { createGiftRow, viralSource, deleteGiftContent, giftByShortId, giftCallState, giftRow, globalLiveAvailable, listGifts, markGift, markVoiceReady, parseContent, storedContent } from "./gift-ledger";
import { isShortId, newShortId } from "../lib/short-id";
import { activeElevenLabsKeys, isElevenLabsAudio, requestElevenLabsAudio, type ElevenLabsAccounts } from "./elevenlabs-keys";
import { removeVideo, videoError, videoStub, type VideoBindings } from "./gift-video-media";
import { ELEVENLABS_MODEL, voiceId } from "./tts";

const greetingModel = (language: string) => language === "bn" ? "eleven_v3" : ELEVENLABS_MODEL;
// The original cache namespace also verified long links made before content_hash existed.
const legacyVoiceKey = "example-greeting-v1";

export const liveGreeting = (env: { GIFT_GREETING_VOICE?: string }) => env.GIFT_GREETING_VOICE !== "recorded";
export type GiftEnv = ElevenLabsAccounts & VideoBindings & { GIFT_GREETING_VOICE?: string; DB: D1Database; GIFT_AUDIO: DurableObjectNamespace; SESSION_SECRET: string };

type Failure = { status: number; errorKey: string };

async function readSmallText(request: Pick<Request, "body">, limit: number): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}

/** Read a small JSON body with a strict byte budget. */
export async function readSmallJson(request: Pick<Request, "body">, limit = 2048): Promise<unknown> {
  const text = await readSmallText(request, limit);
  try { return text === null ? null : JSON.parse(text); } catch { return null; }
}

async function hmac(secret: string, message: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}
const signToken = async (secret: string, id: string, expires: number) => toBase64Url((await hmac(secret, `gift-token:v1|${id}|${expires}`)).slice(0, 16));

/** A random 128-bit id plus expiry, signed so links cannot be forged, enumerated or extended. */
export async function issueGiftToken(secret: string, now = Date.now(), random = (b: Uint8Array) => crypto.getRandomValues(b)) {
  const id = toBase64Url(random(new Uint8Array(16)));
  const expires = dayNumber(now) + GIFT_CONFIG.linkDays;
  return { id, expires, token: `${id}.${expires}.${await signToken(secret, id, expires)}` };
}
export async function verifyGiftToken(secret: string, value: unknown, now = Date.now()) {
  const token = parseGiftToken(value);
  if (!token) return null;
  const expected = await signToken(secret, token.id, token.expires);
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= expected.charCodeAt(i) ^ token.signature.charCodeAt(i);
  if (difference) return null;
  return token.expires < dayNumber(now) ? "expired" as const : token;
}

export function parseGift(body: unknown): { gift?: Gift; errorKey?: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { errorKey: "gift.errors.invalid" };
  const input = body as Record<string, unknown>;
  const gift = normalizeGift(input);
  if (input.lang !== gift.lang || input.topic !== gift.topic || input.occasion !== gift.occasion) return { errorKey: "gift.errors.invalid" };
  const problem = giftProblems(gift)[0];
  return problem ? { errorKey: `gift.errors.${problem.reason}` } : { gift };
}

/** The greeting text for a gift, in the gift's language. */
export async function scriptFor(gift: Gift) {
  const t = fixedT(gift.lang, await loadLocaleResources(gift.lang));
  return giftScript(t as unknown as Translate, gift);
}

/**
 * Keyed hash of the exact greeting script and voice. It names the cached audio and lets the
 * server confirm a recipient's link is unedited, without storing names or messages.
 */
const voiceKey = (env: GiftEnv, gift: Gift) => `elevenlabs-${greetingModel(GIFT_VOICE_LANGUAGES[gift.lang])}|${(env.SANTA_VOICE_ID?.trim() || "unconfigured")}`;
async function scriptHash(secret: string, gift: Gift, script: string, voice: string) {
  const bytes = await hmac(secret, `gift-greeting:v1|${voice}|${gift.lang}|${script}`);
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}
function audioCache(env: GiftEnv, hash: string) {
  return env.GIFT_AUDIO.get(env.GIFT_AUDIO.idFromName(hash));
}

export async function greetingSynthesizer(env: ElevenLabsAccounts, language: string, text: string) {
  const model = greetingModel(language);
  for (const { key } of activeElevenLabsKeys(env)) {
    try {
      const response = await requestElevenLabsAudio(key, voiceId(env, "santa"), text, { model, language, timeout: 8000 });
      if (isElevenLabsAudio(response)) {
        const audio = await response.arrayBuffer();
        if (audio.byteLength) return audio;
      } else {
        await response.body?.cancel().catch(() => {});
      }
    } catch {
      // Try the next configured ElevenLabs account.
    }
  }
  return null;
}

export type CreatedGift = { token: string; id: string; shortId: string; expires: number; voice: boolean; live: boolean; via: "direct" | "recipient" };
/**
 * A sender creates a gift. The content is stored behind a random short id until the
 * link expires or the sender deletes it; the row also keeps limits, status and the script's keyed hash.
 */
export async function createGift(env: GiftEnv, userId: string, body: unknown, options: { now?: number; shortId?: () => string; qa?: boolean; sourceToken?: string; guest?: boolean } = {}): Promise<Failure | CreatedGift> {
  const { gift, errorKey } = parseGift(body);
  if (!gift) return { status: 400, errorKey: errorKey! };
  const now = options.now ?? Date.now();
  const script = await scriptFor(gift);
  const hash = await scriptHash(env.SESSION_SECRET, gift, script, voiceKey(env, gift));
  const { id, expires, token } = await issueGiftToken(env.SESSION_SECRET, now);
  const contentHash = toBase64Url(await hmac(env.SESSION_SECRET, encodeGift(gift)));
  const requestId = (body as { requestId?: string }).requestId;
  if (requestId !== undefined && (typeof requestId !== "string" || !/^[0-9a-f-]{36}$/i.test(requestId))) return { status: 400, errorKey: "gift.errors.invalid" };
  // The existing gift foreign key also scopes ownership and allowance for browser guests.
  if (options.guest) {
    await env.DB.prepare("INSERT INTO user (id, name, email) VALUES (?, '', ?) ON CONFLICT(id) DO NOTHING")
      .bind(userId, `${userId.replace(":", "-")}@example.invalid`).run();
  }
  const content = storedContent(gift);
  const input = body as { qa?: unknown };
  const source = await verifyGiftToken(env.SESSION_SECRET, options.sourceToken, now);
  const sourceGiftId = source && source !== "expired" ? await viralSource(env.DB, source.id, userId) : null;
  const qa = options.qa === true || input.qa === true;
  let shortId = "", created: Awaited<ReturnType<typeof createGiftRow>> = "collision";
  // Draw again if the database has already assigned the code.
  for (let attempt = 0; attempt < 5 && created === "collision"; attempt++) {
    shortId = (options.shortId ?? newShortId)();
    created = await createGiftRow(env.DB, { id, userId, scriptHash: hash, contentHash, requestId, shortId, content, sourceGiftId, qa }, now);
  }
  if (created === "collision") throw new Error("short id collision");
  if (created !== "created" && requestId) {
    const existing = await env.DB.prepare("SELECT id, short_id, expires_day, content_hash, voice_ready, source_gift_id FROM gift WHERE user_id=? AND request_id=? AND deleted_at IS NULL")
      .bind(userId, requestId).first<{ id: string; short_id: string | null; expires_day: number; content_hash: string; voice_ready: number; source_gift_id: string | null }>();
    if (existing?.short_id && existing.content_hash === contentHash) {
      if (existing.expires_day >= dayNumber(now)) await enqueueVideo(env, existing.id, existing.expires_day, gift, script);
      const signature = await signToken(env.SESSION_SECRET, existing.id, existing.expires_day);
      return { id: existing.id, shortId: existing.short_id, expires: existing.expires_day, token: `${existing.id}.${existing.expires_day}.${signature}`, voice: !!existing.voice_ready, live: await globalLiveAvailable(env.DB, now), via: existing.source_gift_id ? "recipient" : "direct" };
    }
  }
  if (created !== "created") return { status: 429, errorKey: "gift.errors.accountLimit" };
  await enqueueVideo(env, id, expires, gift, script);
  const language = !liveGreeting(env) && GIFT_VOICE_LANGUAGES[gift.lang];
  const audio = language && await audioCache(env, hash).fetch("https://audio/", {
    method: "POST", body: JSON.stringify({ language, script, expiresAt: (expires + 1) * 86400000 }),
  }).then(response => response.ok).catch(() => false);
  if (audio) await markVoiceReady(env.DB, id);
  // In live-greeting mode Santa speaks the greeting in the call, so the sender is not told it is missing.
  return { token, id, shortId, expires, voice: liveGreeting(env) || !!audio, live: await globalLiveAvailable(env.DB, now), via: sourceGiftId ? "recipient" : "direct" };
}

export type SharedGift = { gift: Gift; token: string; id: string; shortId: string; expires: number };
/**
 * A short link's gift and the signed token the recipient page uses for status and calls.
 * Expired content is erased on the spot, before the daily purge gets to it.
 */
export async function sharedGift(env: GiftEnv, shortId: unknown, now = Date.now()): Promise<Failure | SharedGift> {
  if (!isShortId(shortId)) return { status: 404, errorKey: "gift.errors.invalid" };
  const row = await giftByShortId(env.DB, shortId);
  if (!row) return { status: 404, errorKey: "gift.errors.invalid" };
  if (row.deleted_at) return { status: 410, errorKey: "gift.errors.removed" };
  if (row.expires_day < dayNumber(now)) {
    if (row.content) await env.DB.prepare("UPDATE gift SET content = NULL WHERE id = ?1").bind(row.id).run();
    return { status: 410, errorKey: "gift.errors.expired" };
  }
  const gift = row.content ? parseContent(row.content) : null;
  if (!gift) return { status: 410, errorKey: "gift.errors.removed" };
  const signature = await signToken(env.SESSION_SECRET, row.id, row.expires_day);
  return { gift, token: `${row.id}.${row.expires_day}.${signature}`, id: row.id, shortId, expires: row.expires_day };
}

export async function deleteGift(env: GiftEnv, userId: string, id: unknown) {
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(id)) return false;
  const removed = await deleteGiftContent(env.DB, userId, id);
  if (env.GIFT_VIDEO && (removed || (await giftRow(env.DB, id))?.user_id === userId)) await removeVideo(env, id);
  return removed;
}

async function enqueueVideo(env: GiftEnv, id: string, expires: number, gift: Gift, script?: string) {
  const stub = videoStub(env, id);
  if (!stub) return;
  const scheduled = await stub.fetch("https://video/job", { method: "POST", body: JSON.stringify({
    id, expiresAt: (expires + 1) * 86400_000, script: script ?? await scriptFor(gift), language: GIFT_VOICE_LANGUAGES[gift.lang],
  }) });
  if (!scheduled.ok) throw new Error("Gift video scheduling unavailable");
}

/** 仅从签名礼物对应的数据库记录取回视频，并为旧短链接首次安排生成。 */
export async function recipientGiftVideo(env: GiftEnv, rawToken: unknown, existingOnly = false): Promise<Response> {
  const row = await resolveGift(env, rawToken);
  if ("errorKey" in row) return videoError(row.status, row.errorKey);
  const stub = videoStub(env, row.id);
  if (!stub) return videoError(503);
  const result = await stub.fetch("https://video/job");
  if (existingOnly || result.status !== 404) return result;
  const gift = row.content && parseContent(row.content);
  if (!gift) return videoError(409, "gift.errors.invalid");
  await enqueueVideo(env, row.id, row.expires_day, gift);
  return stub.fetch("https://video/job");
}

export async function downloadGiftVideo(env: GiftEnv, request: Request): Promise<Response> {
  const form = await readSmallText(request, 512);
  const token = form === null ? null : new URLSearchParams(form).get("token");
  const video = await recipientGiftVideo(env, token, true);
  if (video.status !== 200) return video;
  const headers = new Headers(video.headers);
  headers.set("Content-Disposition", `attachment; filename="${GIFT_VIDEO_FILENAME}"`);
  return new Response(video.body, { status: video.status, headers });
}

/** 旧长链接的正文仅在片段里，验证签名及原文摘要后才允许合成。 */
export async function prepareLegacyGiftVideo(env: GiftEnv, token: unknown, body: unknown) {
  const verified = await validateGiftLink(env, body, token);
  if ("errorKey" in verified) return videoError(verified.status, verified.errorKey);
  if (!env.GIFT_VIDEO) return videoError(503);
  await enqueueVideo(env, verified.row.id, verified.row.expires_day, verified.gift);
  return new Response(null, { status: 204 });
}

/** Resolve a recipient's token to its gift row, or the reason it cannot be used. */
export async function resolveGift(env: GiftEnv, rawToken: unknown) {
  const token = await verifyGiftToken(env.SESSION_SECRET, rawToken);
  if (token === "expired") return { status: 410, errorKey: "gift.errors.expired" } as Failure;
  if (!token) return { status: 403, errorKey: "gift.errors.invalid" } as Failure;
  const row = await giftRow(env.DB, token.id);
  return row && !row.deleted_at ? row : { status: 404, errorKey: "gift.errors.removed" } as Failure;
}

export async function validateGiftLink(env: GiftEnv, body: unknown, token: unknown) {
  const { gift, errorKey } = parseGift(body);
  if (!gift) return { status: 400, errorKey: errorKey! } as Failure;
  const row = await resolveGift(env, token);
  if ("errorKey" in row) return row;
  if (row.content_hash && toBase64Url(await hmac(env.SESSION_SECRET, encodeGift(gift))) === row.content_hash) return { row, gift };
  if (!row.content_hash) {
    const script = await scriptFor(gift);
    if (await scriptHash(env.SESSION_SECRET, gift, script, legacyVoiceKey) === row.script_hash) return { row, gift };
  }
  return { status: 403, errorKey: "gift.errors.invalid" } as Failure;
}

/** Read or prepare the recording for a validated gift. Each script is cached behind its keyed hash. */
export async function greetingAudio(env: GiftEnv, body: unknown): Promise<Failure | { audio: ArrayBuffer }> {
  const verified = await validateGiftLink(env, body, (body as { token?: unknown } | null)?.token);
  if ("errorKey" in verified) return verified;
  const { row, gift } = verified;
  if (!(body as { preview?: boolean }).preview) await markGift(env.DB, row.id, "opened_at");
  const cache = audioCache(env, row.script_hash);
  let cached = await cache.fetch("https://audio/");
  if (!cached.ok && row.content_hash && liveGreeting(env)) {
    const script = await scriptFor(gift);
    const prepared = await cache.fetch("https://audio/", {
      method: "POST",
      body: JSON.stringify({ language: GIFT_VOICE_LANGUAGES[gift.lang], script, expiresAt: (row.expires_day + 1) * 86400000 }),
    });
    if (prepared.ok) {
      await markVoiceReady(env.DB, row.id);
      cached = await cache.fetch("https://audio/");
    }
  }
  if (cached.ok) return { audio: await cached.arrayBuffer() };
  return { status: 503, errorKey: "gift.errors.voiceUnavailable" };
}

/** What a recipient may do now: whether link-funded live time remains and is available today. */
export async function giftStatus(env: GiftEnv, rawToken: unknown, now = Date.now()) {
  const row = await resolveGift(env, rawToken);
  if ("errorKey" in row) return row;
  const [state, global] = await Promise.all([giftCallState(env.DB, row.id), globalLiveAvailable(env.DB, now)]);
  if (!state) return { status: 404, errorKey: "gift.errors.removed" } as Failure;
  const left = !row.live_completed && state.live_seconds_left >= GIFT_CONFIG.linkMinimumSeconds ? state.live_seconds_left : 0;
  const busy = !!state.live_lock && (state.live_lock_until ?? 0) >= now;
  const hadLegacyCall = state.called_at !== null && (state.first_started === null || state.called_at < state.first_started);
  const previous = state.exchanged ? "exchange" : state.heard || state.greeting_played_at !== null ? "greeting"
    : hadLegacyCall ? "gift" : state.first_started !== null ? "retry" : undefined;
  return {
    liveSecondsLeft: left, live: !busy && global && left > 0, busy, previous,
    canReplay: !!state.voice_ready || state.greeting_played_at !== null,
    liveReason: busy ? "busy" as const : !global ? "capacity" as const : !left ? "used" as const : undefined,
  };
}

/** Status flags the recipient's page reports; nothing about what the child says. */
export async function giftEvent(env: GiftEnv, body: unknown) {
  const input = body && typeof body === "object" ? body as { token?: unknown; event?: unknown } : {};
  if (input.event !== "opened" && input.event !== "played") return { status: 400, errorKey: "gift.errors.invalid" } as Failure;
  const row = await resolveGift(env, input.token);
  if ("errorKey" in row) return row;
  await markGift(env.DB, row.id, input.event === "opened" ? "opened_at" : "greeting_played_at");
  return { ok: true };
}

export const senderGifts = (env: GiftEnv, userId: string) => listGifts(env.DB, userId);
