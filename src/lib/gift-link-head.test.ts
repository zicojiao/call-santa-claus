import { describe, it, expect } from "vitest";
import { giftLinkHead } from "./seo";
import { normalizeGift, parseGiftToken, decodeGift, giftUrl } from "./gift";
import { fontsForText, ogNode, scriptFonts } from "../server/og-image";

const gift = normalizeGift({ name: "Lily", from: "May", relation: "Grandma", detail: "a red bike", occasion: "christmas", topic: "wish", lang: "en" });
const meta = (head: ReturnType<typeof giftLinkHead>, key: string) => head.meta.find(m => ("property" in m && m.property === key) || ("name" in m && m.name === key)) as { content?: string } | undefined;

describe("short link page head", () => {
  it("gives a personal, unindexed preview with the recipient’s first name", () => {
    const head = giftLinkHead({
      ok: true, gift, token: "t", id: "i", shortId: "aB3xK9pQ", expires: 1,
      preview: { title: "A wish from Santa for Lily", description: "Open your video call to hear Santa’s wish for you.", imageAlt: "Santa is calling Lily!", url: "https://example.com/gift/aB3xK9pQ", image: "https://example.com/og/gift/aB3xK9pQ.jpg?v=7", lang: "en" },
    });
    expect(meta(head, "og:title")?.content).toBe("A wish from Santa for Lily");
    expect(meta(head, "og:description")?.content).toBe("Open your video call to hear Santa’s wish for you.");
    expect(meta(head, "og:image")?.content).toBe("https://example.com/og/gift/aB3xK9pQ.jpg?v=7");
    expect(meta(head, "og:image:width")?.content).toBe("1200");
    expect(meta(head, "og:url")?.content).toBe("https://example.com/gift/aB3xK9pQ");
    expect(meta(head, "twitter:card")?.content).toBe("summary_large_image");
    expect(meta(head, "twitter:image")?.content).toBe("https://example.com/og/gift/aB3xK9pQ.jpg?v=7");
    expect(meta(head, "robots")?.content).toBe("noindex, nofollow");
    expect(JSON.stringify(head)).not.toContain("red bike");
  });
  it("falls back to the generic gift head for unknown, expired or deleted links", () => {
    const head = giftLinkHead({ ok: false, errorKey: "gift.errors.removed", status: 410 });
    expect(meta(head, "robots")?.content).toBe("noindex, nofollow");
    expect(meta(head, "og:image")?.content).toMatch(/\/brand\/og\/en\.jpg\?v=santa-video-gift-v2$/);
    expect(head.meta.filter(m => "name" in m && m.name === "robots")).toHaveLength(1);
  });
});

describe("both link formats", () => {
  it("legacy /gift?g=<token>#<gift> still decodes; short /gift/<id> paths are told apart by the path segment", () => {
    const url = new URL(giftUrl("https://example.com", gift, "AAAAAAAAAAAAAAAAAAAAAA.20822.BBBBBBBBBBBBBBBBBBBBBB"));
    expect(url.pathname).toBe("/gift");
    expect(parseGiftToken(url.searchParams.get("g"))).toMatchObject({ id: "AAAAAAAAAAAAAAAAAAAAAA", expires: 20822 });
    expect(decodeGift(url.hash)).toEqual(gift);
  });
});

describe("share image layout", () => {
  it("loads script fonts only when the text needs them", () => {
    expect(scriptFonts("Lily")).toEqual([]);
    expect(scriptFonts("莉莉")).toEqual(["NotoSansCJK-Bold.ttf"]);
    expect(scriptFonts("지민")).toEqual(["NotoSansKR-Bold.ttf"]);
    expect(scriptFonts("ليلى")).toEqual(["NotoSansArabic-Bold.ttf"]);
    expect(scriptFonts("प्रिया")).toEqual(["NotoSansDevanagari-Bold.ttf"]);
    expect(scriptFonts("রাহুল")).toEqual(["NotoSansBengali-Bold.ttf"]);
    expect(scriptFonts("Алиса")).toEqual(["NotoSans-Bold.ttf"]);
    expect(fontsForText({ eyebrow: "来电", title: "Lily，圣诞老人来电", cta: "点击接听", lang: "zh-CN" })).toContain("NotoSansCJK-Bold.ttf");
  });
  it("puts the name in as text data (no markup) and marks right-to-left names", () => {
    const node = JSON.stringify(ogNode({ eyebrow: "Incoming call", title: "<b>ليلى</b>", cta: "Tap to answer", lang: "en" }));
    expect(node).toContain('"text":"<b>ليلى</b>"');
    expect(node).toContain('"dir":"rtl"');
  });
});
