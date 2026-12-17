import { expect, it, vi } from "vitest";
import { addUser, memoryD1 } from "../test/memory-d1";
import { createGift, type GiftEnv } from "./gift";
import { GIFT_CONFIG } from "../lib/gift-config";
import { reserveGiftLive, settleGiftLive } from "./gift-ledger";

const { env } = vi.hoisted(() => ({ env: {} }));
vi.mock("cloudflare:workers", () => ({ env, DurableObject: class {} }));
import { api } from "./api";

function post(path: string, body: unknown, cookie = "") {
  return api(new Request("https://preview.test/api" + path, {
    method: "POST", headers: { Origin: "https://preview.test", Cookie: cookie }, body: JSON.stringify(body),
  }));
}

async function setup() {
  const DB = memoryD1();
  const user = await addUser(DB);
  const fetch = vi.fn(async (request: Request) => {
    if (new URL(request.url).pathname === "/start") return Response.json(await request.json());
    return new Response(null);
  });
  let recorded = false;
  const audio = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      recorded = true;
      return new Response(null, { status: 201 });
    }
    return recorded ? new Response("recording") : new Response(null, { status: 404 });
  });
  const bindings = {
    SESSION_SECRET: "test-only-secret-for-this-request",
    GOOGLE_CLIENT_ID: "",
    GOOGLE_CLIENT_SECRET: "",
    DB,
    SANTA_VOICE_ID: "test-voice", SPATIUS_AVATAR_ID: "test-avatar", SPATIUS_APP_ID: "test-app",
    SPATIUS_API_KEY: "test-key",
    ELEVENLABS_API_KEY: "test-key",
    SANTA_VIDEO_ENABLED: "true",
    GIFT_AUDIO: { idFromName: (id: string) => id, get: () => ({ fetch: audio }) },
    FAMILIES: { idFromName: (id: string) => id, get: () => ({ fetch }) },
  };
  Object.assign(env, bindings);
  const gift = { name: "Sam", lang: "en", from: "Pat", occasion: "christmas", topic: "wish", detail: "a kite", relation: "" };
  const created = await createGift(bindings as unknown as GiftEnv, user, gift);
  if ("errorKey" in created) throw new Error(created.errorKey);
  const { name, ...details } = gift;
  const body = { character: "santa", mode: "video", giftToken: created.token, gift: details, children: [{ id: "gift", name, wish: "", deed: "" }], spokenGreeting: true };
  return { audio, gift, created, fetch, DB, body };
}

it.each([
  ["/gift/create", {}, 401, "gift.errors.signIn"],
  ["/call/start", { character: "santa", mode: "video" }, 401, "calls.signInRequired"],
  ["/gift/greeting", { token: "gift" }, 400, "gift.errors.invalid"],
] as const)("checks access for %s before contacting TTS or reserving quota", async (path, body, status, errorKey) => {
  const { fetch, audio } = await setup();
  Object.assign(env, { GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret" });
  const response = await post(path, body);
  expect(response.status).toBe(status);
  expect(await response.json()).toMatchObject({ errorKey });
  expect(fetch).not.toHaveBeenCalled();
  expect(audio).not.toHaveBeenCalled();
});

it("uses the sender's signed browser cookie to create, list and delete a gift without login providers", async () => {
  const { gift } = await setup();
  const get = (path: string, cookie = "") => api(new Request("https://preview.test/api" + path, { headers: { Cookie: cookie } }));
  const options = await get("/gift/options");
  const setCookie = options.headers.get("Set-Cookie")!;
  expect(setCookie).toContain("HttpOnly");
  expect(setCookie).toContain("Secure");
  const cookie = setCookie.split(";")[0];
  expect(await options.json()).toMatchObject({ google: false, email: false, user: null });

  const draft = { ...gift, requestId: crypto.randomUUID() };
  const created = await post("/gift/create", draft, cookie);
  expect(created.status).toBe(200);
  const { id } = await created.json() as { id: string };
  expect(await (await post("/gift/create", draft, cookie)).json()).toMatchObject({ id });
  expect((await post("/gift/create", { ...gift, requestId: crypto.randomUUID() }, cookie)).status).toBe(429);
  expect(await (await get("/gift/mine", cookie)).json()).toMatchObject({
    gifts: [expect.objectContaining({ id })], limits: { remaining: 0 },
  });

  const otherCookie = (await get("/gift/options")).headers.get("Set-Cookie")!.split(";")[0];
  expect(await (await get("/gift/mine", otherCookie)).json()).toMatchObject({ gifts: [] });
  expect((await post("/gift/delete", { id }, otherCookie)).status).toBe(404);
  expect((await post("/gift/delete", { id }, cookie)).status).toBe(200);
  expect(await (await get("/gift/mine", cookie)).json()).toMatchObject({ gifts: [] });
});

it("allows a guest to start a call with the link's reserved minutes and greeting", async () => {
  const { body, created } = await setup();
  const response = await post("/call/start", body);
  expect(response.status).toBe(200);
  expect(response.headers.get("Set-Cookie")).toContain("santa_family=");
  expect(await response.json()).toMatchObject({
    giftId: created.id, giftFunding: { seconds: GIFT_CONFIG.linkLiveSeconds },
    spokenGreeting: expect.stringContaining("Sam"),
  });
});

it("allows guests to use a cached recording and never reads audio for an altered gift", async () => {
  const { audio, gift, created } = await setup();
  const valid = { ...gift, token: created.token };
  expect((await post("/gift/greeting", { ...valid, name: "Molly" })).status).toBe(403);
  expect(audio).not.toHaveBeenCalled();
  const response = await post("/gift/greeting", valid);
  expect(response.headers.get("content-type")).toBe("audio/mpeg");
  expect(await response.text()).toBe("recording");
  expect((await post("/gift/greeting", valid)).status).toBe(200);
  expect(audio.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
});

it("rejects a forged or exhausted gift before starting a guest call", async () => {
  const { body, created, DB, fetch } = await setup();
  const token = created.token.slice(0, -1) + (created.token.endsWith("a") ? "b" : "a");
  expect((await post("/call/start", { ...body, giftToken: token })).status).toBe(403);
  expect(fetch).not.toHaveBeenCalled();
  await DB.prepare("UPDATE gift SET live_seconds_left = 0 WHERE id = ?").bind(created.id).run();
  expect((await post("/call/start", body)).status).toBe(402);
  expect(fetch.mock.calls.every(([request]) => new URL(request.url).pathname !== "/start")).toBe(true);
});

it("reports an active gift, then its settled outcome without duplicating the receipt or refund", async () => {
  const { created, DB } = await setup();
  const status = async () => (await api(new Request("https://preview.test/api/gift/status?token=" + encodeURIComponent(created.token)))).json();
  expect(await status()).toMatchObject({ live: true, busy: false });
  const start = Date.now();
  const reserved = await reserveGiftLive(DB, created.id, 180, start);
  if (typeof reserved === "string") throw new Error(reserved);
  expect(await status()).toMatchObject({ live: false, busy: true });
  const receipt = {
    id: "session", giftId: created.id, started: start, connected: start + 1000, ended: start + 21000,
    seconds: 20, endReason: "用户挂断", firstAudio: true, exchanged: true, qa: true,
  };
  await settleGiftLive(DB, reserved, 20, receipt.ended, receipt);
  await settleGiftLive(DB, reserved, 20, receipt.ended, receipt);
  expect(await status()).toMatchObject({ live: false, busy: false, previous: "exchange", liveSecondsLeft: 0 });
  expect(await reserveGiftLive(DB, created.id, 180)).toBe("completed");
  const { results } = await DB.prepare("SELECT * FROM call_receipt WHERE gift_id = ?").bind(created.id).all();
  expect(results).toEqual([expect.objectContaining({ id: "session", seconds: 20, ended_at: receipt.ended, exchanged: 1 })]);
});

it("issues a short-lived Direct Mode token only for a signed, active gift", async () => {
  const { created } = await setup();
  const mint = vi.fn(async () => Response.json({ sessionToken: "test-session" }));
  vi.stubGlobal("fetch", mint);
  try {
    const token = (value: string) => api(new Request("https://preview.test/api/gift/replay-token", {
      method: "POST",
      headers: { Origin: "https://preview.test", "X-Gift-Token": value },
    }));
    expect((await token("forged")).status).toBe(403);
    expect(mint).not.toHaveBeenCalled();
    const response = await token(created.token);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ sessionToken: "test-session" });
    expect(mint).toHaveBeenCalledWith("https://console.us-west.spatius.ai/v1/console/session-tokens", expect.objectContaining({
      method: "POST",
      body: expect.stringMatching(/"expireAt":\d+/),
    }));
  } finally {
    vi.unstubAllGlobals();
  }
});
