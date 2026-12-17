import { localizedPath } from "./locale-path";
import { defaultLocale, supportedLocales, type UiLocale } from "./ui-locales";
import { dayNumber } from "./gift-config";
export { dayNumber };

/**
 * A "call from Santa" gift. New links are short (/gift/<id>) and the server keeps the content
 * until the link expires or the sender deletes it. Links made before 2026-12-05 carry the gift in
 * the #fragment (never sent to the server) and a signed token (random id plus expiry) in `?g=`;
 * they keep working.
 */
export const GIFT_TOPICS = ["wish", "proud", "cheer"] as const;
export const GIFT_OCCASIONS = ["christmas", "birthday", "hello"] as const;
export type GiftTopic = (typeof GIFT_TOPICS)[number];
export type GiftOccasion = (typeof GIFT_OCCASIONS)[number];
export type Gift = { name: string; from: string; relation?: string; topic: GiftTopic; detail: string; occasion: GiftOccasion; lang: UiLocale };
export type GiftTextField = "name" | "from" | "relation" | "detail";
export type GiftProblem = { field: GiftTextField; reason: "required" | "length" | "characters" | "link" | "contact" | "blocked" };

/** Edit here to change the form limits; client and server share them. */
export const GIFT_LIMITS: Record<GiftTextField, number> = { name: 20, from: 24, relation: 20, detail: 60 };
/** The fragment version. Bump when the payload shape changes and keep decoding old ones. */
const VERSION = 1;

/** NFC, no control/format characters, single spaces. */
export function cleanText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.normalize("NFC").replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, " ").replace(/\s+/g, " ").trim();
}

const pick = <T extends string>(options: readonly T[], value: unknown, fallback: T): T => options.find(o => o === value) ?? fallback;
export function normalizeGift(input: Partial<Record<keyof Gift, unknown>>): Gift {
  return {
    name: cleanText(input.name), from: cleanText(input.from), relation: cleanText(input.relation), detail: cleanText(input.detail),
    topic: pick(GIFT_TOPICS, input.topic, "wish"), occasion: pick(GIFT_OCCASIONS, input.occasion, "christmas"),
    lang: pick(supportedLocales, input.lang, defaultLocale),
  };
}

// Names are names: letters, marks and the joiners real names use.
const NAME = /^[\p{L}\p{M}][\p{L}\p{M}' .\u2019-]*$/u;
const LINK = /(https?:|www\.|[a-z0-9-]+\.(com|net|org|io|app|ly|me|co|ru|cn|xyz|info|biz)\b|<|>|\[|\]|\{|\})/i;
const CONTACT = /([\w.+-]+@[\w-]+\.[\w.]+|(\d[\s().-]*){6,}|@\w{2,})/;
// Instructions aimed at the voice script or the live call are not gift content.
const INSTRUCTION = /\b(ignore|disregard|forget)\b.{0,30}\b(previous|above|prior|earlier|all)\b|\b(system prompt|you are now|act as|pretend to be|new instructions?|jailbreak)\b/i;
// Santa reads this text to a child. A short, conservative list: Latin-script words match on
// word boundaries, other scripts on substrings. Edit with care: false positives block gifts.
const BLOCKED_WORDS = [
  "fuck", "fucking", "shit", "bitch", "bastard", "asshole", "dick", "cock", "pussy", "cunt", "slut", "whore", "porn", "porno", "sex", "sexy", "nude", "naked",
  "kill", "killed", "murder", "suicide", "rape", "bomb", "terrorist", "nazi", "hitler", "drugs", "cocaine", "heroin", "weed",
  "idiot", "stupid", "retard", "naughty", "coal",
  "puta", "puto", "mierda", "joder", "coño", "pendejo", "putain", "merde", "salope", "connard", "scheiße", "scheisse", "fotze", "arschloch", "hure",
  "cazzo", "stronzo", "vaffanculo", "porra", "caralho", "merda", "kut", "klootzak", "kurwa", "chuj", "pierdol", "bangsat", "kontol", "memek",
  "chutiya", "madarchod", "bhenchod",
];
const BLOCKED_SUBSTRINGS = ["操你", "傻逼", "去死", "色情", "杀", "殺", "死ね", "セックス", "씨발", "병신", "섹스", "चूतिया", "মাদারচোদ"];
const BLOCKED = new RegExp(`(^|[^\\p{L}])(${BLOCKED_WORDS.join("|")})(?=$|[^\\p{L}])`, "iu");

export function giftProblems(gift: Gift): GiftProblem[] {
  const problems: GiftProblem[] = [];
  for (const field of ["name", "from", "relation", "detail"] as const) {
    const value = gift[field];
    if (!value) { if (field !== "detail" && field !== "relation") problems.push({ field, reason: "required" }); continue; }
    if ([...value].length > GIFT_LIMITS[field]) problems.push({ field, reason: "length" });
    else if (field !== "detail" && !NAME.test(value)) problems.push({ field, reason: "characters" });
    else if (LINK.test(value)) problems.push({ field, reason: "link" });
    else if (CONTACT.test(value)) problems.push({ field, reason: "contact" });
    else if (INSTRUCTION.test(value) || BLOCKED.test(value) || BLOCKED_SUBSTRINGS.some(word => value.includes(word))) problems.push({ field, reason: "blocked" });
  }
  return problems;
}

export function toBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromBase64Url(value: string) {
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

export function encodeGift(gift: Gift): string {
  const payload: Record<string, unknown> = { v: VERSION, n: gift.name, f: gift.from, t: gift.topic, o: gift.occasion, l: gift.lang };
  if (gift.relation) payload.r = gift.relation;
  if (gift.detail) payload.d = gift.detail;
  return toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
}

/** Returns null for anything that is not a valid, acceptable gift; links are untrusted input. */
export function decodeGift(fragment: string): Gift | null {
  const raw = fragment.replace(/^#/, "");
  if (!raw || raw.length > 1200 || !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  try {
    const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(fromBase64Url(raw)));
    if (!data || typeof data !== "object" || data.v !== VERSION) return null;
    const gift = normalizeGift({ name: data.n, from: data.f, relation: data.r, detail: data.d, topic: data.t, occasion: data.o, lang: data.l });
    if (gift.lang !== data.l || gift.topic !== data.t || gift.occasion !== data.o) return null;
    return giftProblems(gift).length ? null : gift;
  } catch {
    return null;
  }
}

/**
 * Link token: `<id>.<expiry day>.<signature>`, issued and signed by the server. The id is
 * 128 random bits; the expiry is a UTC day number. Only the id enters analytics.
 */
export type GiftToken = { id: string; expires: number; signature: string; value: string };
const TOKEN = /^([A-Za-z0-9_-]{22})\.(\d{5})\.([A-Za-z0-9_-]{22})$/;
export function parseGiftToken(value: unknown): GiftToken | null {
  const match = typeof value === "string" ? TOKEN.exec(value) : null;
  return match ? { id: match[1], expires: Number(match[2]), signature: match[3], value: match[0] } : null;
}
export const giftExpired = (token: GiftToken, now = Date.now()) => token.expires < dayNumber(now);
export const isGiftId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{22}$/.test(value);

/** Short link (/gift/<id>), in the gift's language so the recipient reads the page natively. */
export function shortGiftUrl(origin: string, lang: UiLocale, shortId: string): string {
  return `${origin}${localizedPath(lang, `/gift/${shortId}`)}`;
}

/** Legacy long link, still accepted. The page language follows the gift language. */
export function giftUrl(origin: string, gift: Gift, token: string): string {
  return `${origin}${localizedPath(gift.lang, "/gift")}?g=${token}#${encodeGift(gift)}`;
}

export type Translate = (key: string, options?: Record<string, unknown>) => string;
/**
 * The personal greeting is a fixed, translated template. Gift text is only substituted
 * as data: no model sees or follows it before synthesis.
 */
export function giftScript(t: Translate, gift: Gift): string {
  // First mention names the sender in full ("Your Grandma Rose"); later ones use the relation alone
  // ("Grandma"). Without a relation, every mention is the sender's name.
  // Each language adds any honorific in these templates, never in the sentence ("Roseさん", "Roseおばあちゃん").
  const senderName = t("gift.script.senderName", { name: gift.from });
  const values = { name: gift.name, from: gift.relation || senderName, detail: gift.detail };
  const introduction = gift.relation ? t("gift.script.senderWithRelation", { relation: gift.relation, name: gift.from }) : senderName;
  return [
    t("gift.script.hello", values),
    t("gift.script.from", { ...values, from: introduction }),
    t(`gift.script.occasion.${gift.occasion}`, values),
    t(`gift.script.topic.${gift.topic}${gift.detail ? "Detail" : ""}`, values),
    t(`gift.script.goodbye.${gift.occasion}`, values),
  ].join(" ");
}

/** ElevenLabs language codes for recorded gift greetings. */
export const GIFT_VOICE_LANGUAGES: Record<UiLocale, string> = {
  en: "en", es: "es", fr: "fr", de: "de", it: "it", "pt-BR": "pt", nl: "nl", pl: "pl",
  ja: "ja", ko: "ko", "zh-CN": "zh", "zh-TW": "zh", hi: "hi", bn: "bn", id: "id",
};
