import { createServerFn } from "@tanstack/react-start";
import type { Gift } from "./gift";

/** The personal link preview of a short link, in the gift's language. */
export type GiftLinkPreview = { title: string; description: string; imageAlt: string; url: string; image: string; lang: string };
/** What the recipient page of a short link receives: the gift and its signed token, or why not. */
export type SharedGiftData =
  | { ok: true; gift: Gift; token: string; id: string; shortId: string; expires: number; preview: GiftLinkPreview }
  | { ok: false; errorKey: string; status: number };

/** Server function: looks the short id up (rate limited). Runs in-process during SSR. */
export const loadSharedGift = createServerFn({ method: "GET" })
  .validator((id: unknown) => (typeof id === "string" ? id.slice(0, 16) : ""))
  .handler(async ({ data }): Promise<SharedGiftData> => {
    const { lookupShortLink } = await import("../server/gift-links");
    const { getRequest, setResponseHeader, setResponseStatus } = await import("@tanstack/react-start/server");
    const request = getRequest();
    const result = await lookupShortLink(request, data);
    setResponseHeader("Cache-Control", "private, no-store");
    setResponseHeader("X-Robots-Tag", "noindex, nofollow");
    if ("errorKey" in result) {
      setResponseStatus(result.status);
      return { ok: false, errorKey: result.errorKey, status: result.status };
    }
    const [{ fixedT, loadLocaleResources }, text, { shortGiftUrl }] = await Promise.all([import("../i18n"), import("./gift-share-text"), import("./gift")]);
    const t = fixedT(result.gift.lang, await loadLocaleResources(result.gift.lang)) as unknown as import("./gift").Translate;
    const origin = new URL(request.url).origin;
    const preview: GiftLinkPreview = {
      title: text.ogTitle(t, result.gift), description: text.ogDescription(t),
      imageAlt: text.giftImageTitle(t, result.gift.name), url: shortGiftUrl(origin, result.gift.lang, result.shortId),
      image: new URL(text.giftImagePath(result.shortId), origin).href, lang: result.gift.lang,
    };
    return { ok: true, gift: result.gift, token: result.token, id: result.id, shortId: result.shortId, expires: result.expires, preview };
  });
