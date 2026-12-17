import { classifyCallSource, readCallSource } from "../lib/call-source";
import { submitGiftReview, reviewScreenshot } from "./gift-review";
import { noticeCountry } from "./feishu";
import { edgeQa, recipesRedirect } from "./qa";
import { createGift, deleteGift, downloadGiftVideo, giftEvent, giftStatus, greetingAudio, prepareLegacyGiftVideo, recipientGiftVideo, resolveGift, readSmallJson, scriptFor, senderGifts, validateGiftLink, verifyGiftToken } from "./gift";
import { santaVideoAvailable, spatiusSanta } from "./avatar";
import { santaVideoReadiness } from "./avatar-readiness";
import { callSchema } from "../lib/schema";
import { globalLiveAvailable, senderAllowance, reserveGiftLive, settleGiftLive, type LiveReservation } from "./gift-ledger";
import { authOptions, getAuth, sessionUser } from "./auth";
import { GIFT_CONFIG } from "../lib/gift-config";
import type { CallLimit } from "../lib/call-quota";
import { defaultT } from "../i18n";
import { env as bindings } from "cloudflare:workers";
import type { Secrets } from "./agora";
const encoder = new TextEncoder();
const requestOptsOut = (request: Request) => request.headers.get("DNT") === "1" || request.headers.get("Sec-GPC") === "1";
async function sign(s: string, key: string) {
  const k = await crypto.subtle.importKey(
    "raw",
    encoder.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return Array.from(
    new Uint8Array(await crypto.subtle.sign("HMAC", k, encoder.encode(s))),
  )
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
async function identity(request: Request, env: Secrets) {
  if (!env.SESSION_SECRET) throw new Error("Missing session secret");
  const cookie = request.headers
    .get("cookie")
    ?.split("; ")
    .find((c) => c.startsWith("santa_family="))
    ?.split("=")[1];
  if (cookie) {
    const [id, mac] = cookie.split(".");
    if (
      /^[a-f0-9-]{36}$/.test(id) &&
      mac === (await sign(id, env.SESSION_SECRET))
    )
      return { id, cookie: null };
  }
  const id = crypto.randomUUID();
  return {
    id,
    cookie: `santa_family=${id}.${await sign(id, env.SESSION_SECRET)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000${new URL(request.url).protocol === "https:" ? "; Secure" : ""}`,
  };
}
export async function api(request: Request) {
  const response = await handleApi(request);
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(response.body, { status: response.status, headers });
}
async function handleApi(request: Request) {
  const env = bindings as unknown as Secrets & { QA_EGRESS_IPS?: string; DB: D1Database; GIFT_AUDIO: DurableObjectNamespace; BETTER_AUTH_SECRET?: string; GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string; RESEND_API_KEY?: string; EMAIL_FROM?: string; GIFT_GREETING_VOICE?: string; ADMIN_EMAILS?: string };
  const url = new URL(request.url),
    path = url.pathname.replace("/api", "");
  if (request.method === "POST" && request.headers.get("origin") !== url.origin)
    return Response.json(
      {
        error: defaultT("errors.pleaseUseThisWebsiteToMakeRequests"),
        errorKey: "errors.pleaseUseThisWebsiteToMakeRequests",
      },
      { status: 403 },
    );
  const failure = (status: number, errorKey: string) => Response.json({ error: defaultT(errorKey), errorKey }, { status });
  const providers = authOptions(env);
  const guestMode = !providers.google && !providers.email;
  const currentAccount = () => guestMode ? null : sessionUser(env, request);
  try {
    if (path === "/metrics" || path === "/admin/metrics") return failure(404, "errors.notFound");
    if (path === "/gift/review" && request.method === "POST") {
      const user = await currentAccount();
      return user ? submitGiftReview(request, env, user) : Response.json({ errorKey: "gift.errors.signIn" }, { status: 401 });
    }
    if (request.method === "GET" && /^\/gift\/review-image\/[0-9a-f-]{36}$/.test(path)) return reviewScreenshot(env.DB, path.split("/").pop()!);
    if (path === "/gift/video" && request.method === "GET") {
      return recipientGiftVideo(env, request.headers.get("X-Gift-Token"), url.searchParams.get("existing") === "1");
    }
    if (path === "/gift/video/download" && request.method === "POST") {
      return downloadGiftVideo(env, request);
    }
    if (path === "/gift/replay-token" && request.method === "POST") {
      const gift = await resolveGift(env, request.headers.get("X-Gift-Token"));
      if ("errorKey" in gift) return failure(gift.status, gift.errorKey);
      if (!spatiusSanta(env)) return failure(503, "errors.videoUnavailable");
      const limiter = (bindings as unknown as { GIFT_LOOKUP_LIMIT?: RateLimit }).GIFT_LOOKUP_LIMIT;
      if (limiter && !(await limiter.limit({ key: `replay:${gift.id}` })).success) return failure(429, "gift.errors.tooMany");
      try {
        const tokenResponse = await fetch("https://console.us-west.spatius.ai/v1/console/session-tokens", {
          method: "POST", redirect: "manual", signal: AbortSignal.timeout(8000),
          headers: { "Content-Type": "application/json", "X-API-Key": env.SPATIUS_API_KEY!.trim() },
          body: JSON.stringify({ expireAt: Math.floor(Date.now() / 1000) + 120 }),
        });
        if (tokenResponse.ok) {
          const data = await tokenResponse.json<{ sessionToken?: unknown }>();
          if (typeof data.sessionToken === "string" && data.sessionToken) return Response.json({ sessionToken: data.sessionToken });
        }
      } catch { /* The recipient can still play the recording. */ }
      return failure(503, "errors.videoUnavailable");
    }
    if (path === "/gift/video/prepare" && request.method === "POST") {
      return prepareLegacyGiftVideo(env, request.headers.get("X-Gift-Token"), await readSmallJson(request));
    }
    if (path === "/avatar/config" && request.method === "GET") {
      const config = santaVideoAvailable(env) && spatiusSanta(env);
      return config ? Response.json(config) : new Response(null, { status: 204 });
    }
    const qa = edgeQa(request, env.QA_EGRESS_IPS);
    const referralCookie = `HttpOnly; SameSite=Lax; Path=/api/gift/create${url.protocol === "https:" ? "; Secure" : ""}`;
    if (path === "/gift/referral" && request.method === "POST") {
      if (requestOptsOut(request)) return new Response(null, { status: 204 });
      const body = await readSmallJson(request) as { token?: unknown } | null;
      const token = await verifyGiftToken(env.SESSION_SECRET, body?.token);
      if (!token || token === "expired") return new Response(null, { status: 400 });
      return new Response(null, { status: 204, headers: {
        "Set-Cookie": `santa_gift_ref=${token.value}; ${referralCookie}; Max-Age=1800`,
      } });
    }
    if (path === "/qa-context" && request.method === "GET") return Response.json({ qa });
    if (path === "/recipes" && request.method === "GET") return recipesRedirect(request, qa);
    if (path.startsWith("/auth/")) {
      if (path === "/auth/sign-in/magic-link" && request.method === "POST") {
        // Limit sign-in emails per address and per network so the form cannot be used to mail strangers.
        const body = await readSmallJson(request.clone(), 4096) as { email?: unknown } | null;
        const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
        if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(email)) return Response.json({ errorKey: "gift.errors.email" }, { status: 400 });
        const attemptId = crypto.randomUUID();
        const ip = await sign(request.headers.get("cf-connecting-ip") ?? "local", env.SESSION_SECRET);
        const limited = async (name: string, maximum: number) => (await env.FAMILIES.get(env.FAMILIES.idFromName(name)).fetch(new Request("https://internal/gift-limit", { method: "POST", body: JSON.stringify({ attemptId, kind: "magic", maximum }) }))).ok;
        if (!await limited(`limit-${ip}`, GIFT_CONFIG.magicLinkPerNetworkDaily) || !await limited(`magic-${await sign(email, env.SESSION_SECRET)}`, GIFT_CONFIG.magicLinkPerEmailDaily))
          return Response.json({ errorKey: "gift.errors.tooMany" }, { status: 429 });
      }
      return await getAuth(env, url.origin).handler(request);
    }
    if (path === "/gift/options" && request.method === "GET") {
      const user = await currentAccount();
      const cookie = guestMode ? (await identity(request, env)).cookie : null;
      return Response.json({ ...providers, user: user ? { name: user.name, email: user.email, image: user.image } : null },
        { headers: cookie ? { "Set-Cookie": cookie } : undefined });
    }
    const who = await identity(request, env),
      stub = env.FAMILIES.get(env.FAMILIES.idFromName(who.id));
    const internal = (p: string, body?: unknown) =>
      stub.fetch(
        new Request(`https://internal${p}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body ?? {}),
        }),
      );
    let response: Response | undefined;
    const networkLimiter = async () => {
      const key = await sign(request.headers.get("cf-connecting-ip") ?? "local", env.SESSION_SECRET);
      return { name: `limit-${key}`, stub: env.FAMILIES.get(env.FAMILIES.idFromName(`limit-${key}`)) };
    };
    if (path.startsWith("/gift/")) {
      const senderId = async () => guestMode ? `guest:${who.id}` : (await currentAccount())?.id;

      if (path === "/gift/create" && request.method === "POST") {
        const owner = await senderId();
        if (!owner) response = failure(401, "gift.errors.signIn");
        else {
          const body = await readSmallJson(request);
          const network = await networkLimiter();
          const limitRequest = () => new Request("https://internal/gift-limit", {
            method: "POST", body: JSON.stringify({ attemptId: crypto.randomUUID(), kind: "voice", maximum: GIFT_CONFIG.voicePerNetworkDaily }),
          });
          if (!(await network.stub.fetch(limitRequest())).ok || !(await stub.fetch(limitRequest())).ok) {
            response = failure(429, "gift.errors.tooMany");
          } else {
            const sourceToken = requestOptsOut(request) ? undefined : /(?:^|;\s*)santa_gift_ref=([^;]+)/.exec(request.headers.get("cookie") ?? "")?.[1];
            const result = await createGift(env, owner, body, { qa, sourceToken, guest: guestMode });
            response = "errorKey" in result ? failure(result.status, result.errorKey) : Response.json(result);
            if (sourceToken && response.ok) response.headers.append("Set-Cookie", `santa_gift_ref=; ${referralCookie}; Max-Age=0`);
          }
        }
      } else if (path === "/gift/mine" && request.method === "GET") {
        const owner = await senderId();
        response = owner ? Response.json({ gifts: await senderGifts(env, owner), limits: await senderAllowance(env.DB, owner) }) : failure(401, "gift.errors.signIn");
      } else if (path === "/gift/delete" && request.method === "POST") {
        // The sender erases a gift's names and message now; its link stops working.
        const owner = await senderId();
        const body = await readSmallJson(request) as { id?: unknown } | null;
        response = !owner ? failure(401, "gift.errors.signIn") : await deleteGift(env, owner, body?.id) ? Response.json({ ok: true }) : failure(404, "gift.errors.removed");
      } else if (path === "/gift/greeting" && request.method === "POST") {
        const result = await greetingAudio(env, await readSmallJson(request));
        response = "errorKey" in result ? failure(result.status, result.errorKey) : new Response(result.audio, { headers: { "Content-Type": "audio/mpeg" } });
      } else if (path === "/gift/status" && request.method === "GET") {
        const result = await giftStatus(env, url.searchParams.get("token"));
        if ("errorKey" in result) response = failure(result.status, result.errorKey);
        else {
          const video = url.searchParams.get("video") === "1" && await santaVideoReadiness(env) === "ready";
          const live = result.live && santaVideoAvailable(env) && !!spatiusSanta(env);
          response = Response.json({ ...result, live, video, greeting: live ? "live" : "recorded" });
        }
      } else if (path === "/gift/event" && request.method === "POST") {
        const result = await giftEvent(env, await readSmallJson(request));
        response = "errorKey" in result ? failure(result.status, result.errorKey) : Response.json(result);
      } else response = failure(404, "errors.notFound");
    } else if (path === "/account" && request.method === "GET") {
      response = await internal("/account");
      if (response.ok) {
        const account = await response.json() as { callLimit: CallLimit };
        const limiter = await networkLimiter();
        const network = await (await limiter.stub.fetch(new Request("https://internal/limit/status"))).json() as CallLimit;
        response = Response.json({ ...account, callLimit: network.remaining < account.callLimit.remaining ? network : account.callLimit });
      }
    } else if (path === "/call/start" && request.method === "POST") {
      const raw = await readSmallJson(request, 16_384) as Record<string, unknown> | null;
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return failure(400, "gift.errors.invalid");
      const { giftToken, callSource, ...input } = raw;
      const caller = await currentAccount();
      if (!caller && giftToken === undefined && input.gift === undefined) return failure(401, "calls.signInRequired");
      if (input.character !== "santa" || input.mode !== "video") return failure(400, "errors.videoUnavailable");
      // Only the server writes the spoken greeting, from the validated gift.
      delete input.spokenGreeting;
      let giftId: string | undefined;
      if (giftToken !== undefined || input.gift !== undefined) {
        const parsed = callSchema.safeParse(input);
        if (!parsed.success || !parsed.data.gift || parsed.data.character !== "santa" || parsed.data.children.length !== 1)
          return failure(400, "gift.errors.invalid");
        const verified = await validateGiftLink(env, { ...parsed.data.gift, name: parsed.data.children[0].name }, giftToken);
        if ("errorKey" in verified) return failure(verified.status, verified.errorKey);
        const { gift, row } = verified;
        giftId = row.id;
        input.children = [{ id: "gift", name: gift.name, wish: gift.topic === "wish" ? gift.detail : "", deed: gift.topic === "proud" ? gift.detail : "" }];
        if (row.live_completed) return failure(409, "gift.blessing.greeting");
        input.spokenGreeting = await scriptFor(gift);
        if (!await globalLiveAvailable(env.DB)) return failure(503, "gift.errors.liveCapacity");
      }
      if (!spatiusSanta(env)) return failure(503, "errors.videoUnavailable");
      const limiter = await networkLimiter();
      const attemptId = crypto.randomUUID();
      const limit = await limiter.stub.fetch(new Request("https://internal/limit", { method: "POST", body: JSON.stringify({ attemptId }) }));
      if (!limit.ok) response = limit;
      else {
        let succeeded = false;
        // A gift link's shared minutes fund the call first; once used up, the browser's own balance does.
        let giftFunding: LiveReservation | undefined;
        try {
          if (giftId) {
            const reservation = await reserveGiftLive(env.DB, giftId, 360);
            if (reservation === "expired") response = failure(410, "gift.errors.expired");
            else if (reservation === "capacity") response = failure(503, "gift.errors.liveCapacity");
            else if (reservation === "busy") response = failure(409, "gift.errors.liveBusy");
            else if (reservation === "completed") response = failure(409, "gift.blessing.greeting");
            else if (reservation === "empty") response = failure(402, "errors.youNeedMoreCallMinutes");
            else if (typeof reservation === "object") giftFunding = reservation;
          }
          if (!response) {
            const metricsOptOut = requestOptsOut(request);
            const audience = env.FEISHU_ELEVENLABS_WEBHOOK && !metricsOptOut ? {
              callerId: caller?.id ?? null,
              country: noticeCountry(request),
              source: readCallSource(callSource) ?? classifyCallSource(request.headers.get("Referer") ?? url.href, url.origin),
            } : undefined;
            response = await internal("/start", {
              ...input, giftFunding, giftId, audience, metricsOptOut, metricsQa: qa,
              quotaReservation: { networkName: limiter.name, networkAttempt: attemptId },
            });
          }
          succeeded = response.ok;
        }
        finally {
          // Release only this reservation on failure; never erase other callers' quota.
          if (!succeeded) {
            await limiter.stub.fetch(new Request("https://internal/limit/finish", { method: "POST", body: JSON.stringify({ attemptId, succeeded: false }) }));
            if (giftFunding) await settleGiftLive(env.DB, giftFunding, 0);
          }
        }
      }
    } else if (path === "/call/heartbeat" && request.method === "POST")
      response = await internal("/heartbeat", { ...await request.json() as object, metricsOptOut: requestOptsOut(request) });
    else if (path === "/call/stop" && request.method === "POST")
      response = await internal("/stop", { ...await request.json() as object, metricsOptOut: requestOptsOut(request) });
    else if (path === "/account/delete" && request.method === "POST")
      response = await internal("/delete");
    else if ((path === "/checkout" || path === "/checkout/complete") && request.method === "POST") {
      response = failure(503, "errors.purchasesAreUnavailable");
    } else
      response = Response.json(
        { error: defaultT("errors.notFound"), errorKey: "errors.notFound" },
        { status: 404 },
      );
    response ??= Response.json({ error: defaultT("errors.notFound"), errorKey: "errors.notFound" }, { status: 404 });
    const headers = new Headers(response.headers);
    if (who.cookie) headers.set("Set-Cookie", who.cookie);
    return new Response(response.body, { status: response.status, headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    // A fixed diagnostic category is safe to expose; never return raw provider errors.
    const failureKind = /blockConcurrencyWhile/i.test(message) ? "object_lock_timeout"
      : /reset|restarted|replaced/i.test(message) ? "object_reset"
      : /timeout|timed out/i.test(message) ? "request_timeout"
      : "internal";
    return Response.json(
      {
        error: defaultT("errors.theServiceIsTemporarilyUnavailablePleaseTry"),
        errorKey: "errors.theServiceIsTemporarilyUnavailablePleaseTry",
        failureKind,
      },
      { status: 503 },
    );
  }
}
