import { describe, it, expect } from "vitest";
import { SHARE_PLATFORMS, channelForSource, orderedPlatforms, shareAction, withSource, SOURCE_CODES, type Device } from "./share-targets";
import { SHARE_MESSAGE_MAX, giftOgText, ogDescription, ogTitle, senderLabel, shareEmail, shareMessage } from "./gift-share-text";
import { normalizeGift, type Translate } from "./gift";
import { fixedT, loadLocaleResources, supportedLocales } from "../i18n";

const desktop: Device = { mobile: false, apple: false };
const iphone: Device = { mobile: true, apple: true };
const content = {
  url: "https://example.com/gift/aB3xK9pQ?s=wa", message: "🎅 Santa has a call for Lily & Max!", title: "A wish from Santa for Lily",
  image: "https://example.com/og/gift/aB3xK9pQ.jpg", emailSubject: "A call for Lily", emailBody: "Hi\n\nlink",
};
const e = encodeURIComponent;

describe("share targets", () => {
  it("builds each platform's documented share URL with the link and message", () => {
    const href = (p: (typeof SHARE_PLATFORMS)[number], d = desktop) => {
      const action = shareAction(p, content, d);
      return action.kind === "link" ? action.href : action.kind;
    };
    const both = e(`${content.message} ${content.url}`);
    expect(href("whatsapp")).toBe(`https://wa.me/?text=${both}`);
    expect(href("telegram")).toBe(`https://t.me/share/url?url=${e(content.url)}&text=${e(content.message)}`);
    expect(href("sms", iphone)).toBe(`sms:?&body=${both}`);
    expect(href("email")).toBe(`mailto:?subject=${e(content.emailSubject)}&body=${e(content.emailBody)}`);
    expect(href("line", iphone)).toBe(`https://line.me/R/share?text=${e(`${content.message}\n${content.url}`)}`);
    expect(href("line")).toBe(`https://social-plugins.line.me/lineit/share?url=${e(content.url)}&text=${e(content.message)}`);
    expect(href("facebook")).toBe(`https://www.facebook.com/sharer/sharer.php?u=${e(content.url)}`);
    expect(href("x")).toBe(`https://x.com/intent/post?text=${e(content.message)}&url=${e(content.url)}`);
    expect(href("threads")).toBe(`https://www.threads.net/intent/post?text=${e(content.message)}&url=${e(content.url)}`);
    expect(href("bluesky")).toBe(`https://bsky.app/intent/compose?text=${both}`);
    expect(href("reddit")).toBe(`https://www.reddit.com/submit?url=${e(content.url)}&title=${e(content.title)}`);
    expect(href("pinterest")).toBe(`https://www.pinterest.com/pin/create/button/?url=${e(content.url)}&media=${e(content.image)}&description=${e(content.message)}`);
    expect(href("linkedin")).toBe(`https://www.linkedin.com/sharing/share-offsite/?url=${e(content.url)}`);
    expect(href("viber", iphone)).toBe(`viber://forward?text=${both}`);
    expect(href("snapchat")).toBe(`https://www.snapchat.com/scan?attachmentUrl=${e(content.url)}`);
    expect(href("weibo")).toBe(`https://service.weibo.com/share/share.php?url=${e(content.url)}&title=${e(content.message)}`);
    expect(href("messenger", iphone)).toBe(`fb-messenger://share/?link=${e(content.url)}`);
    // No web share URL: copy then open, or a QR code — never a dead button.
    expect(shareAction("messenger", content, desktop)).toEqual({ kind: "copy", open: "https://www.messenger.com/" });
    expect(shareAction("instagram", content, desktop)).toEqual({ kind: "copy", open: "https://www.instagram.com/direct/inbox/" });
    expect(shareAction("tiktok", content, desktop)).toEqual({ kind: "copy", open: "https://www.tiktok.com/messages" });
    expect(shareAction("kakaotalk", content, desktop)).toEqual({ kind: "copy" });
    expect(shareAction("wechat", content, desktop)).toEqual({ kind: "qr" });
  });

  it("tags links with a short source code and reads it back", () => {
    expect(withSource("https://example.com/gift/aB3xK9pQ", "whatsapp")).toBe("https://example.com/gift/aB3xK9pQ?s=wa");
    expect(new Set(Object.values(SOURCE_CODES)).size).toBe(Object.keys(SOURCE_CODES).length);
    for (const [channel, code] of Object.entries(SOURCE_CODES)) expect(channelForSource(code)).toBe(channel);
    expect(channelForSource("zz")).toBeUndefined();
    expect(channelForSource(null)).toBeUndefined();
  });

  it("orders apps by the gift's language and hides app-only targets where they cannot open", () => {
    expect(orderedPlatforms("zh-CN", desktop).primary.slice(0, 2)).toEqual(["wechat", "line"]);
    expect(orderedPlatforms("zh-TW", desktop).primary.slice(0, 2)).toEqual(["line", "wechat"]);
    expect(orderedPlatforms("ko", iphone).primary[0]).toBe("kakaotalk");
    expect(orderedPlatforms("ja", iphone).primary[0]).toBe("line");
    for (const lang of ["pt-BR", "es", "id", "hi", "bn"] as const) expect(orderedPlatforms(lang, iphone).primary[0]).toBe("whatsapp");
    expect(orderedPlatforms("en", iphone).primary.slice(0, 3)).toEqual(["sms", "whatsapp", "messenger"]);
    const pc = orderedPlatforms("en", { mobile: false, apple: false });
    expect([...pc.primary, ...pc.more]).not.toContain("sms");
    expect([...pc.primary, ...pc.more]).not.toContain("viber");
    expect(pc.primary).toHaveLength(6);
    const phone = orderedPlatforms("de", iphone);
    expect(new Set([...phone.primary, ...phone.more])).toEqual(new Set(SHARE_PLATFORMS));
  });
});

describe("share wording", () => {
  const longest = normalizeGift({ name: "Maximilianalexander", from: "Hildegardelisabetha", relation: "Großmutterchen", topic: "wish", detail: "", occasion: "christmas", lang: "en" });
  it.each(supportedLocales)("%s: warm default message that fits SMS/X with the link; preview names only", async lang => {
    const t = fixedT(lang, await loadLocaleResources(lang)) as unknown as Translate;
    const gift = { ...longest, lang, detail: "a red bike" };
    const message = shareMessage(t, gift);
    expect(message).toContain(gift.name);
    expect(message).toContain(gift.from);
    expect(message).not.toMatch(/\{\{|\}\}/);
    // X counts the link as 23 characters, plus a space.
    expect([...message].length + 24).toBeLessThanOrEqual(280);
    expect([...message].length).toBeLessThanOrEqual(SHARE_MESSAGE_MAX);
    for (const text of [ogTitle(t, gift), ogDescription(t), ...Object.values(giftOgText(t, gift))]) {
      expect(text).not.toContain("a red bike");
      expect(text).not.toContain(gift.from);
      expect(text).not.toContain(gift.relation);
      expect(text).not.toMatch(/\{\{/);
    }
    expect(ogTitle(t, gift)).toContain(gift.name);
    expect(giftOgText(t, gift).title).toContain(gift.name);
    const email = shareEmail(t, gift, message, "https://example.com/gift/aB3xK9pQ?s=em");
    expect(email.subject).toContain(gift.name);
    expect(email.body).toContain("https://example.com/gift/aB3xK9pQ?s=em");
  });
  it("names the sender naturally", async () => {
    const en = fixedT("en", undefined) as unknown as Translate;
    expect(senderLabel(en, { from: "May", relation: "Grandma" })).toBe("Grandma May");
    expect(senderLabel(en, { from: "May", relation: "" })).toBe("May");
    const ja = fixedT("ja", await loadLocaleResources("ja")) as unknown as Translate;
    expect(senderLabel(ja, { from: "May", relation: "おばあちゃん" })).toBe("Mayおばあちゃん");
    expect(shareMessage(en, normalizeGift({ name: "Lily", from: "May", relation: "Grandma", topic: "wish", occasion: "christmas", lang: "en" })))
      .toBe("🎅 Lily, Santa has a little wish just for you! Open your video call to hear it. With love, Grandma May");
  });
});
