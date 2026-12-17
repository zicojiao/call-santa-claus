import type { UiLocale } from "./ui-locales";

/**
 * Where a gift link can be shared, and how. Each `href` follows the platform's documented share
 * URL (links in the comments). Platforms without a web share URL copy the message and link, then
 * open the app or site ("copy"), or show a QR code to scan ("qr"). Each shared link carries a
 * two-letter `s` code so opens can be counted per platform; the recipient page removes it.
 */
export const SHARE_PLATFORMS = [
  "sms", "whatsapp", "messenger", "telegram", "email", "line", "kakaotalk", "wechat", "facebook", "x", "threads",
  "bluesky", "reddit", "pinterest", "linkedin", "viber", "snapchat", "instagram", "tiktok", "weibo",
] as const;
export type SharePlatform = (typeof SHARE_PLATFORMS)[number];
/** Also counted: the copy button, the system share sheet and the QR code. */
export type ShareChannel = SharePlatform | "copy" | "native";

/** The `s` parameter on shared links. Short so the link stays short. */
export const SOURCE_CODES: Record<ShareChannel, string> = {
  sms: "sm", whatsapp: "wa", messenger: "ms", telegram: "tg", email: "em", line: "ln", kakaotalk: "kt", wechat: "wc", facebook: "fb", x: "x",
  threads: "th", bluesky: "bs", reddit: "rd", pinterest: "pi", linkedin: "li", viber: "vb", snapchat: "sc", instagram: "ig", tiktok: "tt", weibo: "wb",
  copy: "cp", native: "sh",
};
const BY_CODE = Object.fromEntries(Object.entries(SOURCE_CODES).map(([channel, code]) => [code, channel])) as Record<string, ShareChannel>;
export const channelForSource = (code: string | null | undefined): ShareChannel | undefined => (code ? BY_CODE[code] : undefined);

export function withSource(url: string, channel: ShareChannel) {
  const next = new URL(url);
  next.searchParams.set("s", SOURCE_CODES[channel]);
  return next.href;
}

export type ShareContent = { url: string; message: string; title: string; image: string; emailSubject: string; emailBody: string };
export type Device = { mobile: boolean; apple: boolean };
export type ShareAction =
  | { kind: "link"; href: string; newTab: boolean }
  /** Copy message and link, then (optionally) open the app or its website. */
  | { kind: "copy"; open?: string }
  | { kind: "qr" };

const e = encodeURIComponent;
/** Message and link in one string, for apps that take a single text field. */
const joined = (c: ShareContent) => `${c.message} ${c.url}`;

export function shareAction(platform: SharePlatform, c: ShareContent, device: Device): ShareAction {
  const web = (href: string): ShareAction => ({ kind: "link", href, newTab: true });
  const app = (href: string): ShareAction => ({ kind: "link", href, newTab: false });
  switch (platform) {
    // RFC 5724; "sms:?&body=" is read by both iOS and Android Messages.
    // https://www.rfc-editor.org/rfc/rfc5724 · https://developer.apple.com/library/archive/featuredarticles/iPhoneURLScheme_Reference/SMSLinks/SMSLinks.html
    case "sms": return app(`sms:?&body=${e(joined(c))}`);
    // https://faq.whatsapp.com/5913398998672934 ("Use click to chat" → wa.me/?text=)
    case "whatsapp": return web(`https://wa.me/?text=${e(joined(c))}`);
    // Messenger's web Send Dialog needs a registered Facebook app id, so desktop copies and opens messenger.com.
    // On phones the app's share URL takes the link: https://developers.facebook.com/docs/messenger-platform/discovery/m-me-links/
    case "messenger": return device.mobile ? app(`fb-messenger://share/?link=${e(c.url)}`) : { kind: "copy", open: "https://www.messenger.com/" };
    // https://core.telegram.org/widgets/share#custom-buttons
    case "telegram": return web(`https://t.me/share/url?url=${e(c.url)}&text=${e(c.message)}`);
    // RFC 6068: https://www.rfc-editor.org/rfc/rfc6068
    case "email": return app(`mailto:?subject=${e(c.emailSubject)}&body=${e(c.emailBody)}`);
    // Phones: https://developers.line.biz/en/docs/line-login/using-line-url-scheme/#sending-text-messages
    // Desktop (line.me/R/ only redirects to the home page there): the LINE share button page,
    // https://developers.line.biz/en/docs/line-social-plugins/install-guide/using-line-share-buttons/
    case "line": return device.mobile
      ? web(`https://line.me/R/share?text=${e(`${c.message}\n${c.url}`)}`)
      : web(`https://social-plugins.line.me/lineit/share?url=${e(c.url)}&text=${e(c.message)}`);
    // KakaoTalk sharing needs the Kakao JavaScript SDK and a registered app key
    // (https://developers.kakao.com/docs/latest/en/message/js-link); copy, then paste in KakaoTalk.
    case "kakaotalk": return { kind: "copy" };
    // WeChat has no web share URL; scanning the QR code opens the page inside WeChat, where it can be forwarded.
    case "wechat": return { kind: "qr" };
    // https://developers.facebook.com/docs/plugins/share-button/ (sharer.php, "u" parameter)
    case "facebook": return web(`https://www.facebook.com/sharer/sharer.php?u=${e(c.url)}`);
    // https://developer.x.com/en/docs/x-for-websites/tweet-button/guides/web-intent
    case "x": return web(`https://x.com/intent/post?text=${e(c.message)}&url=${e(c.url)}`);
    // https://developers.facebook.com/docs/threads/threads-web-intents
    case "threads": return web(`https://www.threads.net/intent/post?text=${e(c.message)}&url=${e(c.url)}`);
    // https://docs.bsky.app/docs/advanced-guides/intent-links
    case "bluesky": return web(`https://bsky.app/intent/compose?text=${e(joined(c))}`);
    // Reddit publishes no share-URL reference; /submit with url and title is the form its own share uses.
    case "reddit": return web(`https://www.reddit.com/submit?url=${e(c.url)}&title=${e(c.title)}`);
    // https://developers.pinterest.com/docs/web-features/save/ ("Create a custom Save button")
    case "pinterest": return web(`https://www.pinterest.com/pin/create/button/?url=${e(c.url)}&media=${e(c.image)}&description=${e(c.message)}`);
    // https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/share-on-linkedin (share-offsite)
    case "linkedin": return web(`https://www.linkedin.com/sharing/share-offsite/?url=${e(c.url)}`);
    // https://developers.viber.com/docs/tools/share-button/ (needs the Viber app; offered on phones only)
    case "viber": return app(`viber://forward?text=${e(joined(c))}`);
    // https://developers.snap.com/snap-kit/creative-kit/web (Share to Snapchat via snapchat.com/scan?attachmentUrl=)
    case "snapchat": return web(`https://www.snapchat.com/scan?attachmentUrl=${e(c.url)}`);
    // Instagram and TikTok have no web share URL: copy, then open messages in the app or website.
    case "instagram": return { kind: "copy", open: "https://www.instagram.com/direct/inbox/" };
    case "tiktok": return { kind: "copy", open: "https://www.tiktok.com/messages" };
    // https://open.weibo.com/wiki/ShareCode (share.php with url and title)
    case "weibo": return web(`https://service.weibo.com/share/share.php?url=${e(c.url)}&title=${e(c.message)}`);
  }
}

/** Platforms that only work with the app installed are hidden where they cannot work. */
export function platformAvailable(platform: SharePlatform, device: Device) {
  if (platform === "viber") return device.mobile;
  if (platform === "sms") return device.mobile || device.apple;
  return true;
}

/**
 * The first row, by the gift's language (where the recipient lives) — the rest go under "More".
 * Chinese: WeChat and LINE; Korean: KakaoTalk; Japanese: LINE; Portuguese, Spanish, Indonesian,
 * Hindi and Bengali: WhatsApp; English and the rest: Messages, WhatsApp, Messenger.
 */
const FIRST: Partial<Record<UiLocale, SharePlatform[]>> = {
  "zh-CN": ["wechat", "line", "weibo", "email", "sms", "whatsapp"],
  "zh-TW": ["line", "wechat", "messenger", "facebook", "sms", "email"],
  ko: ["kakaotalk", "sms", "line", "instagram", "email", "facebook"],
  ja: ["line", "sms", "x", "email", "instagram", "messenger"],
  "pt-BR": ["whatsapp", "instagram", "messenger", "telegram", "sms", "email"],
  es: ["whatsapp", "messenger", "instagram", "telegram", "sms", "email"],
  id: ["whatsapp", "telegram", "instagram", "line", "sms", "email"],
  hi: ["whatsapp", "instagram", "telegram", "messenger", "sms", "email"],
  bn: ["whatsapp", "messenger", "telegram", "instagram", "sms", "email"],
};
const DEFAULT_FIRST: SharePlatform[] = ["sms", "whatsapp", "messenger", "email", "facebook", "telegram"];
export const PRIMARY_COUNT = 6;

export function orderedPlatforms(lang: UiLocale, device: Device): { primary: SharePlatform[]; more: SharePlatform[] } {
  const available = SHARE_PLATFORMS.filter(p => platformAvailable(p, device));
  const first = (FIRST[lang] ?? DEFAULT_FIRST).filter(p => available.includes(p));
  // Fill the row from the default order when a preferred app is unavailable here (e.g. SMS on a PC).
  for (const p of [...DEFAULT_FIRST, ...available]) if (first.length < PRIMARY_COUNT && !first.includes(p) && available.includes(p)) first.push(p);
  return { primary: first, more: available.filter(p => !first.includes(p)) };
}
