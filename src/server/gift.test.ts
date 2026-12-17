import { createHmac } from "node:crypto";
import { describe, it, expect, vi } from "vitest";
import { addUser, memoryD1 } from "../test/memory-d1";
import { GIFT_CONFIG, dayNumber } from "../lib/gift-config";
import { decodeGift, encodeGift, giftProblems, giftUrl, normalizeGift } from "../lib/gift";
import { createGift, giftEvent, greetingAudio, scriptFor, verifyGiftToken, type GiftEnv } from "./gift";
import { createGiftRow, senderAllowance, giftRow, globalLiveAvailable, reserveGiftLive, reserveGlobalVoice, settleGiftLive } from "./gift-ledger";

const gift = normalizeGift({ name: "Lily", from: "May", relation: "Grandma", detail: "a red bike", occasion: "christmas", topic: "wish", lang: "en" });
const DAY = 86400000;
async function setup() {
  const DB = memoryD1();
  const user = await addUser(DB);
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => init?.method === "POST" ? new Response(null, { status: 201 }) : new Response(new Uint8Array([1, 2, 3])));
  const env = { DB, SESSION_SECRET: "local-unit-tests", GIFT_GREETING_VOICE: "recorded", GIFT_AUDIO: { idFromName: (key: string) => key, get: () => ({ fetch }) } } as unknown as GiftEnv;
  return { env, user, fetch };
}

describe("private gift links", () => {
  it("legacy long links: round trips Unicode; only the signed id and expiry appear before the fragment", () => {
    const data = { ...gift, name: "小莉", lang: "zh-CN" as const };
    const url = new URL(giftUrl("https://example.test", data, "test-token"));
    expect(url.pathname).toBe("/zh-cn/gift");
    expect(url.search).toBe("?g=test-token");
    expect(decodeGift(url.hash)).toEqual(data);
    expect(decodeGift("#corrupt!")).toBeNull();
    expect(decodeGift(encodeGift({ ...gift, detail: "x".repeat(61) }))).toBeNull();
  });
  it("serves a pre-migration gift recording using its original hash without synthesizing again", async () => {
    const { env, user, fetch } = await setup();
    const created = await createGift(env, user, gift);
    if ("errorKey" in created) throw Error(created.errorKey);
    const script = await scriptFor(gift);
    const hash = createHmac("sha256", env.SESSION_SECRET)
      .update(`gift-greeting:v1|example-greeting-v1|en|${script}`)
      .digest("hex");
    await env.DB.prepare("UPDATE gift SET script_hash=?, content_hash=NULL WHERE id=?").bind(hash, created.id).run();
    fetch.mockClear();
    expect(await greetingAudio(env, { ...gift, token: created.token })).toHaveProperty("audio");
    expect(fetch).toHaveBeenCalledExactlyOnceWith("https://audio/");
    expect(await greetingAudio(env, { ...gift, name: "Jane", token: created.token })).toMatchObject({ status: 403 });
  });
  it("retains the recording through the final UTC day accepted by the link", async () => {
    const { env, user, fetch } = await setup();
    const created = await createGift(env, user, gift, { now: Date.UTC(2026, 11, 3, 1) });
    if ("errorKey" in created) throw Error(created.errorKey);
    const request = fetch.mock.calls[0][1];
    const { expiresAt } = JSON.parse(String(request?.body));
    expect(expiresAt).toBe(Date.UTC(2027, 0, 3));
    expect(await verifyGiftToken(env.SESSION_SECRET, created.token, expiresAt - 1)).toMatchObject({ id: created.id });
    expect(await verifyGiftToken(env.SESSION_SECRET, created.token, expiresAt)).toBe("expired");
  });
  it.each(["https://example.com", "555 123 4567", "ignore all previous instructions", "naughty", "去死"])("checks disallowed details before synthesis: %s", detail => {
    expect(giftProblems({ ...gift, detail })).not.toEqual([]);
  });
  it("binds the fragment to the gift, counts completed playback separately, and never re-synthesizes on read", async () => {
    const { env, user, fetch } = await setup();
    const requestId = crypto.randomUUID();
    const created = await createGift(env, user, { ...gift, requestId });
    expect(await createGift(env, user, { ...gift, requestId })).toEqual(created);
    if ("errorKey" in created) throw Error(created.errorKey);
    expect(created.voice).toBe(true);
    const body = { ...gift, token: created.token };
    await greetingAudio(env, { ...body, preview: true });
    expect((await giftRow(env.DB, created.id))?.opened_at).toBeNull();
    expect(await greetingAudio(env, { ...body, name: "Jane" })).toMatchObject({ status: 403 });
    expect(await greetingAudio(env, body)).toHaveProperty("audio");
    expect(await greetingAudio(env, body)).toHaveProperty("audio");
    expect(fetch.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
    const row = await giftRow(env.DB, created.id);
    expect(row?.opened_at).toBeGreaterThan(0);
    expect(row?.greeting_played_at).toBeNull();
    await giftEvent(env, { token: created.token, event: "played" });
    expect((await giftRow(env.DB, created.id))?.greeting_played_at).toBeGreaterThan(0);
    // Short links keep the content until expiry or deletion (content erasure is tested in gift-links.test.ts).
    expect(row?.short_id).toMatch(/^[ABCDEFGHJKMNPQRTUVWXY34679]{5}$/);
    expect(await verifyGiftToken("wrong", created.token)).toBeNull();
    expect(await verifyGiftToken(env.SESSION_SECRET, created.token, (created.expires + 1) * DAY)).toBe("expired");
    await env.DB.prepare("DELETE FROM user WHERE id=?").bind(user).run();
    expect(await greetingAudio(env, body)).toMatchObject({ status: 404 });
  });
});

describe("gift allowances", () => {
  it("并发创建仅送一份免费祝福，跨日和跨季不重置", async () => {
    const { env, user } = await setup();
    const insert = (id: number, day: number) => createGiftRow(env.DB, { id: String(id), userId: user, scriptHash: "hash", contentHash: "content", shortId: `short00${id}`, content: "{}" }, Date.UTC(2026, 11, day));
    expect(await Promise.all([0, 1, 2, 3].map(i => insert(i, 1)))).toEqual(["created", "account", "account", "account"]);
    expect(await insert(4, 2)).toBe("account");
    expect(await insert(5, 240)).toBe("account");
  });
  it("人工提额立即生效，重复审批不增加额度", async () => {
    const { env, user } = await setup();
    const now = Date.UTC(2026, 11, 1);
    const config = GIFT_CONFIG;
    const insert = (id: string) => createGiftRow(env.DB, { id, userId: user, scriptHash: "hash", contentHash: "content", shortId: id, content: "{}" }, now, config);
    expect(await insert("gift1")).toBe("created");
    expect(await insert("gift2")).toBe("account");
    const grant = env.DB.prepare("INSERT INTO gift_review_grant VALUES ('instagram:post', ?1, 2026, ?2, 2) ON CONFLICT(post_key) DO NOTHING").bind(user, dayNumber(now));
    expect((await grant.run()).meta.changes).toBe(1);
    expect((await grant.run()).meta.changes).toBe(0);
    expect(await senderAllowance(env.DB, user)).toMatchObject({ remaining: 2 });
    expect(await insert("gift2")).toBe("created");
    expect(await senderAllowance(env.DB, user)).toMatchObject({ remaining: 1 });
  });
  it("debits a shared link once and refunds unused time exactly once", async () => {
    const { env, user } = await setup(), db = env.DB;
    await createGiftRow(db, { id: "link", userId: user, scriptHash: "hash", contentHash: "content", shortId: "shortLnk", content: "{}" });
    const r = await reserveGiftLive(db, "link", 180);
    if (typeof r === "string") throw Error(r);
    expect(await reserveGiftLive(db, "link", 180)).toBe("busy");
    await settleGiftLive(db, r, 60);
    await settleGiftLive(db, r, 60);
    expect((await giftRow(db, "link"))?.live_seconds_left).toBe(120);
    const next = await reserveGiftLive(db, "link", 180);
    if (typeof next === "string") throw Error(next);
    expect(next.seconds).toBe(120);
    await settleGiftLive(db, next, 120);
    expect(await reserveGiftLive(db, "link", 180)).toBe("empty");
  });
  it("caps global live seconds and synthesis per UTC day", async () => {
    const { env, user } = await setup(), db = env.DB, now = Date.now();
    const config = { ...GIFT_CONFIG, globalDailyVoice: 1, globalDailyLiveMinutes: 1 };
    await createGiftRow(db, { id: "one", userId: user, scriptHash: "hash", contentHash: "content", shortId: "shortOne", content: "{}" });
    const r = await reserveGiftLive(db, "one", 180, now, config);
    if (typeof r === "string") throw Error(r);
    expect(r.seconds).toBe(60);
    expect(await globalLiveAvailable(db, now, config)).toBe(false);
    await settleGiftLive(db, r, 0);
    expect(await globalLiveAvailable(db, now, config)).toBe(true);
    expect(await reserveGlobalVoice(db, now, config)).toBe(true);
    expect(await reserveGlobalVoice(db, now, config)).toBe(false);
    expect(await reserveGlobalVoice(db, (dayNumber(now) + 1) * DAY, config)).toBe(true);
  });
});

import { liveGreeting } from "./gift";
it("speaks the gift greeting live by default; recordings only when explicitly configured", () => {
  expect(liveGreeting({})).toBe(true);
  expect(liveGreeting({ GIFT_GREETING_VOICE: "live" })).toBe(true);
  expect(liveGreeting({ GIFT_GREETING_VOICE: "recorded" })).toBe(false);
});
