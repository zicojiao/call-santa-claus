/**
 * Gift limits in one place. The owner may still change these numbers; tests read them from here.
 * Seasons run July–June so a January gift still counts toward the past Christmas.
 */
export const GIFT_CONFIG = {
  /** 每个登录账号累计可免费创建的祝福链接数。 */
  freeLinksPerAccount: 1,
  /** Live call seconds bundled with each link, shared by everyone who opens it. */
  linkLiveSeconds: 180,
  /** A gift-funded call needs at least this much left; below it the recipient uses their own minutes. */
  linkMinimumSeconds: 15,
  /** Days a link stays valid. */
  linkDays: 30,
  /** Site-wide daily circuit breakers. Over the limit, new gifts get the greeting only. */
  globalDailyLiveMinutes: 300,
  globalDailyVoice: 400,
  /** Signed-in gift generation requests per browser and network per UTC day. */
  voicePerNetworkDaily: 40,
  /** Emailed sign-in links per address and per network per day. */
  magicLinkPerEmailDaily: 3,
  magicLinkPerNetworkDaily: 10,
  /** Unknown short-link ids one network may try per UTC day before lookups pause (anti-guessing). */
  unknownLinksPerNetworkDaily: 40,
  /** Short-link lookups per network per minute, per Cloudflare location (wrangler `ratelimits`). */
  linkLookupsPerMinute: 60,
} as const;

export const dayNumber = (now = Date.now()) => Math.floor(now / 86400000);
export const GIFT_VIDEO_FILENAME = "santa-blessing.mp4";
export const GIFT_VIDEO_WATERMARK = {
  url: "/brand/gift-video-watermark.png?v=2",
  width: 216,
  height: 52,
} as const;
export function giftSeason(now = Date.now()) {
  const date = new Date(now);
  return date.getUTCMonth() >= 6 ? date.getUTCFullYear() : date.getUTCFullYear() - 1;
}
