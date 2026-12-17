import { describe, it, expect, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("./og-render", () => ({ renderOgImage: vi.fn(async () => new Uint8Array([0xff, 0xd8, 0xff])) }));

import { addUser, memoryD1 } from "../test/memory-d1";
import { normalizeGift, shortGiftUrl } from "../lib/gift";
import { GIFT_CONFIG, dayNumber } from "../lib/gift-config";
import { isShortId, newShortId, SHORT_ID_LENGTH } from "../lib/short-id";
import { createGift, deleteGift, greetingAudio, sharedGift, validateGiftLink, type GiftEnv } from "./gift";
import { giftRow, listGifts, purgeExpiredContent, senderAllowance } from "./gift-ledger";
import { giftOgResponse, lookupShortLink, type LinkEnv } from "./gift-links";
import { renderOgImage } from "./og-render";

const gift = normalizeGift({ name: "Lily", from: "May", relation: "Grandma", detail: "a red bike", occasion: "christmas", topic: "wish", lang: "en" });
const DAY = 86400000;

/** A Durable Object stand-in for the per-network daily counter (`/gift-limit`). */
function limiterNamespace() {
  const counts = new Map<string, number>();
  return {
    counts,
    idFromName: (name: string) => name,
    get: (name: string) => ({
      fetch: async (request: Request) => {
        const body = await request.json() as { maximum: number; peek?: boolean };
        const count = counts.get(name) ?? 0;
        if (body.peek) return new Response(null, { status: count < body.maximum ? 200 : 429 });
        if (count >= body.maximum) return new Response(null, { status: 429 });
        counts.set(name, count + 1);
        return new Response(null, { status: 200 });
      },
    }),
  };
}

async function setup(options: { burst?: boolean } = {}) {
  const DB = memoryD1();
  const user = await addUser(DB);
  const audio = vi.fn(async () => new Response(new Uint8Array([1])));
  const families = limiterNamespace();
  const assets = vi.fn(async (request: Request) => new Response(`generic ${new URL(request.url).pathname}`));
  const env = {
    DB, SESSION_SECRET: "local-unit-tests", GIFT_AUDIO: { idFromName: (k: string) => k, get: () => ({ fetch: audio }) },
    FAMILIES: families, ASSETS: { fetch: assets },
    GIFT_LOOKUP_LIMIT: { limit: vi.fn(async () => ({ success: options.burst !== false })) },
  } as unknown as LinkEnv & GiftEnv;
  return { env, user, families, assets };
}
const request = (ip = "203.0.113.9") => new Request("https://example.com/gift/x", { headers: { "cf-connecting-ip": ip } });
const ctx = { waitUntil: () => {} } as unknown as ExecutionContext;

describe("short link ids", () => {
  it("generate exactly five allowed characters without modulo bias", () => {
    for (let i = 0; i < 100; i++) expect(newShortId()).toMatch(/^[ABCDEFGHJKMNPQRTUVWXY34679]{5}$/);
    expect(SHORT_ID_LENGTH).toBe(5);
    // 234–255 are rejected. The alphabet has 26 entries, so 25 and 233 map to 9.
    const bytes = [255, 234, 0, 25, 26, 233, 1];
    expect(newShortId(b => { b.set(bytes); return b; })).toBe("A9A9B");
    for (const id of ["K7M4R", "aB3xK9pQ", "Il0O5S2Z"]) expect(isShortId(id)).toBe(true);
    for (const id of ["k7m4r", "K7MIR", "K7M4R\n", "abc", "abcd-fgh"]) expect(isShortId(id)).toBe(false);
  });
});

describe("short gift links", () => {
  it("store the gift behind a short id and resolve it to the same signed token", async () => {
    const { env, user } = await setup();
    const created = await createGift(env, user, gift);
    if ("errorKey" in created) throw Error(created.errorKey);
    expect(created.shortId).toMatch(/^[ABCDEFGHJKMNPQRTUVWXY34679]{5}$/);
    expect(shortGiftUrl("https://example.com", "en", created.shortId)).toBe(`https://example.com/gift/${created.shortId}`);
    expect(shortGiftUrl("https://example.com", "pt-BR", created.shortId)).toBe(`https://example.com/pt-br/gift/${created.shortId}`);
    const shared = await sharedGift(env, created.shortId);
    if ("errorKey" in shared) throw Error(shared.errorKey);
    expect(shared.gift).toEqual(gift);
    expect(shared.token).toBe(created.token);
    // The recipient page then uses the existing token flow unchanged.
    expect(await validateGiftLink(env, shared.gift, shared.token)).toHaveProperty("row");
    const [mine] = await listGifts(env.DB, user);
    expect(mine).toMatchObject({ shortId: created.shortId, name: "Lily", from: "May", relation: "Grandma", lang: "en", detail: gift.detail, occasion: gift.occasion, topic: gift.topic });
    expect(await listGifts(env.DB, "another-sender")).toEqual([]);
    await env.DB.prepare("UPDATE gift SET expires_day = 0 WHERE id = ?1").bind(created.id).run();
    const [expired] = await listGifts(env.DB, user);
    expect(expired.detail).toBeUndefined();
    expect(expired.name).toBeUndefined();
  });

  it("allocates distinct codes when concurrent gifts draw the same code", async () => {
    const { env, user } = await setup();
    const secondUser = await addUser(env.DB, "user-2");
    const nextCode = (fallback: string) => {
      const codes = ["K7M4R", fallback];
      return () => codes.shift()!;
    };
    const results = await Promise.all([
      createGift(env, user, gift, { shortId: nextCode("AAAAA") }),
      createGift(env, secondUser, { ...gift, name: "Noah" }, { shortId: nextCode("BBBBB") }),
    ]);
    expect(results.filter(result => "shortId" in result && result.shortId === "K7M4R")).toHaveLength(1);
    for (const [index, result] of results.entries()) {
      if ("errorKey" in result) throw Error(result.errorKey);
      expect(await sharedGift(env, result.shortId)).toMatchObject({ id: result.id, gift: { name: index === 0 ? "Lily" : "Noah" } });
    }
  });

  it("keeps a case-sensitive legacy code and its share image", async () => {
    const { env, user } = await setup();
    const created = await createGift(env, user, gift, { shortId: () => "aB3xK9pQ" });
    if ("errorKey" in created) throw Error(created.errorKey);
    expect(await lookupShortLink(request(), "aB3xK9pQ", env)).toMatchObject({ id: created.id, gift });
    expect(await lookupShortLink(request(), "AB3xK9pQ", env)).toMatchObject({ status: 404 });
    expect((await giftOgResponse(request(), "aB3xK9pQ", ctx, env)).status).toBe(200);
  });

  it.each(["gift deletion", "account deletion", "expiry"])("never reassigns a code after %s", async (reason) => {
    const { env, user } = await setup();
    const secondUser = await addUser(env.DB, "user-2");
    const first = await createGift(env, user, gift, { shortId: () => "K7M4R" });
    if ("errorKey" in first) throw Error(first.errorKey);
    const now = reason === "expiry" ? (first.expires + 1) * DAY : Date.now();
    if (reason === "gift deletion") await deleteGift(env, user, first.id);
    if (reason === "account deletion") {
      await env.DB.prepare("DELETE FROM user WHERE id = ?").bind(user).run();
      expect(await giftRow(env.DB, first.id)).toBeNull();
    }
    if (reason === "expiry") await purgeExpiredContent(env.DB, now);

    const codes = ["K7M4R", "AAAAA"];
    const second = await createGift(env, secondUser, { ...gift, name: "Noah" }, { now, shortId: () => codes.shift()! });
    expect(second).toMatchObject({ shortId: "AAAAA" });
    expect(await sharedGift(env, "K7M4R", now)).toMatchObject({ status: reason === "account deletion" ? 404 : 410 });
  });

  it("erase gift content on deletion while preserving lifetime usage and enforcing the account limit", async () => {
    const { env, user } = await setup();
    const created = await createGift(env, user, gift);
    if ("errorKey" in created) throw Error(created.errorKey);
    expect(await deleteGift(env, "someone-else", created.id)).toBe(false);
    expect(await deleteGift(env, user, created.id)).toBe(true);
    const row = await giftRow(env.DB, created.id);
    expect(row?.content).toBeNull();
    expect(row?.live_seconds_left).toBe(0);
    expect(JSON.stringify(row)).not.toContain("Lily");
    expect(await sharedGift(env, created.shortId)).toMatchObject({ status: 410, errorKey: "gift.errors.removed" });
    expect(await greetingAudio(env, { ...gift, token: created.token })).toMatchObject({ status: 404 });
    expect(await listGifts(env.DB, user)).toEqual([]);
    expect(row?.deleted_at).toEqual(expect.any(Number));
    expect(await senderAllowance(env.DB, user)).toMatchObject({ remaining: 0 });
    expect(await createGift(env, user, gift)).toMatchObject({ status: 429, errorKey: "gift.errors.accountLimit" });
    expect(await env.DB.prepare("SELECT COUNT(*) AS total FROM gift WHERE user_id = ?")
      .bind(user).first()).toEqual({ total: 1 });
  });

  it("erase the content once the link expires (daily purge and on read), keeping the row for limits", async () => {
    const { env, user } = await setup();
    const now = Date.UTC(2026, 11, 5, 12);
    const a = await createGift(env, user, gift, { now });
    const b = await createGift(env, await addUser(env.DB, "sender-noah"), { ...gift, name: "Noah" }, { now });
    if ("errorKey" in a || "errorKey" in b) throw Error("create");
    const lastDay = dayNumber(now) + GIFT_CONFIG.linkDays;
    expect(await sharedGift(env, a.shortId, lastDay * DAY + DAY - 1)).toHaveProperty("gift");
    // The day after the last valid day: the cron erases both.
    expect(await purgeExpiredContent(env.DB, (lastDay + 1) * DAY)).toBe(2);
    expect((await giftRow(env.DB, a.id))?.content).toBeNull();
    expect(await sharedGift(env, a.shortId, (lastDay + 1) * DAY)).toMatchObject({ status: 410, errorKey: "gift.errors.expired" });
    expect(await purgeExpiredContent(env.DB, (lastDay + 1) * DAY)).toBe(0);
    expect(await giftRow(env.DB, a.id)).not.toBeNull();
  });

  it("expired content read before the purge is erased on the spot", async () => {
    const { env, user } = await setup();
    const now = Date.UTC(2026, 11, 5, 12);
    const created = await createGift(env, user, gift, { now });
    if ("errorKey" in created) throw Error(created.errorKey);
    const after = (dayNumber(now) + GIFT_CONFIG.linkDays + 1) * DAY;
    expect(await sharedGift(env, created.shortId, after)).toMatchObject({ status: 410 });
    expect((await giftRow(env.DB, created.id))?.content).toBeNull();
  });
});

describe("short link lookups are rate limited", () => {
  it("count unknown ids per network and pause lookups at the daily cap", async () => {
    const { env, user, families } = await setup();
    const created = await createGift(env, user, gift);
    if ("errorKey" in created) throw Error(created.errorKey);
    for (let i = 0; i < GIFT_CONFIG.unknownLinksPerNetworkDaily; i++)
      expect(await lookupShortLink(request(), String(i).padStart(8, "0"), env)).toMatchObject({ status: 404 });
    expect([...families.counts.values()]).toEqual([GIFT_CONFIG.unknownLinksPerNetworkDaily]);
    // Even a real link is refused from this network now; other networks are unaffected.
    expect(await lookupShortLink(request(), created.shortId, env)).toMatchObject({ status: 429, errorKey: "gift.errors.tooMany" });
    expect(await lookupShortLink(request("198.51.100.4"), created.shortId, env)).toHaveProperty("gift");
  });
  it("found links do not count; the per-minute limit applies to every lookup", async () => {
    const { env, user, families } = await setup();
    const created = await createGift(env, user, gift);
    if ("errorKey" in created) throw Error(created.errorKey);
    for (let i = 0; i < 5; i++) expect(await lookupShortLink(request(), created.shortId, env)).toHaveProperty("gift");
    expect(families.counts.size).toBe(0);
    const limited = await setup({ burst: false });
    expect(await lookupShortLink(request(), created.shortId, limited.env)).toMatchObject({ status: 429 });
  });
});

describe("personal share image", () => {
  it("renders the gift's image, and falls back to the designed generic image", async () => {
    const { env, user, assets } = await setup();
    const created = await createGift(env, user, { ...gift, lang: "fr" });
    if ("errorKey" in created) throw Error(created.errorKey);
    const response = await giftOgResponse(request(), created.shortId, ctx, env);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(new Uint8Array(await response.arrayBuffer())[0]).toBe(0xff);
    const text = vi.mocked(renderOgImage).mock.calls.at(-1)![1];
    expect(text).toMatchObject({ title: "Lily, le Père Noël t’appelle !", lang: "fr" });
    expect(text).not.toHaveProperty("from");
    expect(JSON.stringify(text)).not.toContain("a red bike");

    vi.mocked(renderOgImage).mockRejectedValueOnce(new Error("wasm"));
    const fallback = await giftOgResponse(request(), created.shortId, ctx, env);
    expect(fallback.status).toBe(200);
    expect(await fallback.text()).toBe("generic /brand/og/fr.jpg");

    const missing = await giftOgResponse(request(), "ZZZZZZZZ", ctx, env);
    expect(missing.status).toBe(404);
    expect(assets).toHaveBeenCalledTimes(2);
  });
});
