import { env as bindings } from "cloudflare:workers";
import { fixedT, loadLocaleResources } from "../i18n";
import type { Gift, Translate } from "../lib/gift";
import { GIFT_IMAGE_VERSION, giftOgText } from "../lib/gift-share-text";
import { GIFT_CONFIG } from "../lib/gift-config";
import { sharedGift, type GiftEnv, type SharedGift } from "./gift";
import { renderOgImage, type OgEnv } from "./og-render";

/**
 * Short gift links (/gift/<id>) on the server: the rate-limited lookup used by the recipient page
 * and the personalised share image.
 */
export type LinkEnv = GiftEnv & OgEnv & { FAMILIES: DurableObjectNamespace; GIFT_LOOKUP_LIMIT?: RateLimit };
type Failure = { status: number; errorKey: string };
const env = () => bindings as unknown as LinkEnv;

async function networkKey(request: Request, secret: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`gift-lookup|${request.headers.get("cf-connecting-ip") ?? "local"}`)));
  return Array.from(mac.slice(0, 16), b => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Two limits keep ids from being guessed: a per-minute burst limit per network (Workers rate
 * limiting, per location), and a daily cap on unknown ids per network (one Durable Object each).
 */
export async function lookupShortLink(request: Request, shortId: string, e: LinkEnv = env()): Promise<Failure | SharedGift> {
  const network = await networkKey(request, e.SESSION_SECRET);
  if (e.GIFT_LOOKUP_LIMIT && !(await e.GIFT_LOOKUP_LIMIT.limit({ key: network })).success) return { status: 429, errorKey: "gift.errors.tooMany" };
  const limiter = e.FAMILIES.get(e.FAMILIES.idFromName(`lookup-${network}`));
  const misses = (peek: boolean) => limiter.fetch(new Request("https://internal/gift-limit", {
    method: "POST", body: JSON.stringify({ attemptId: crypto.randomUUID(), kind: "lookup", maximum: GIFT_CONFIG.unknownLinksPerNetworkDaily, peek }),
  }));
  if (!(await misses(true)).ok) return { status: 429, errorKey: "gift.errors.tooMany" };
  const result = await sharedGift(e, shortId);
  if ("errorKey" in result && result.status === 404) await misses(false);
  return result;
}

/** The share image for a short link. Unknown, expired or deleted links get the generic image. */
export async function giftOgResponse(request: Request, shortId: string, ctx: ExecutionContext, e: LinkEnv = env()): Promise<Response> {
  const found = await lookupShortLink(request, shortId, e);
  const origin = new URL(request.url).origin;
  if ("errorKey" in found) return found.status === 429 ? new Response(null, { status: 429 }) : genericImage(e, origin, "en", 404);
  const { gift } = found;
  // Keyed by the link and its content, so a deleted gift is never served from here (the lookup above fails first).
  const cacheKey = new Request(`https://cache.invalid/gift/${GIFT_IMAGE_VERSION}/${shortId}/${await contentVersion(gift)}.jpg`);
  const cache = typeof caches === "undefined" ? undefined : (caches as unknown as { default: Cache }).default;
  const hit = await cache?.match(cacheKey).catch(() => undefined);
  if (hit) return hit;
  try {
    const t = fixedT(gift.lang, await loadLocaleResources(gift.lang));
    const jpeg = await renderOgImage(e, giftOgText(t as unknown as Translate, gift), origin);
    const response = new Response(jpeg, { headers: imageHeaders(600) });
    ctx.waitUntil(cache?.put(cacheKey, response.clone()).catch(() => {}) ?? Promise.resolve());
    return response;
  } catch (error) {
    console.error("og render failed", error instanceof Error ? error.message : "unknown");
    return genericImage(e, origin, gift.lang, 200);
  }
}

const imageHeaders = (seconds: number) => ({
  "Content-Type": "image/jpeg", "Cache-Control": `public, max-age=${seconds}`, "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff",
});
async function contentVersion(gift: Gift) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(gift))));
  return Array.from(bytes.slice(0, 8), b => b.toString(16).padStart(2, "0")).join("");
}
/** The designed generic image in the gift's language (built by scripts/build-og-images.mjs). */
async function genericImage(e: LinkEnv, origin: string, lang: string, status: number) {
  const file = await e.ASSETS.fetch(new Request(new URL(`/brand/og/${lang.toLowerCase()}.jpg`, origin)));
  return new Response(file.ok ? file.body : null, { status: file.ok ? status : 404, headers: imageHeaders(300) });
}
