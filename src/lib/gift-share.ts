/** Sharing helpers for gift links and thank-you notes. No content leaves except via the user's chosen app. */
export type ShareResult = "shared" | "copied" | "cancelled" | "failed";

/** System share sheet when available, otherwise copy to the clipboard. */
export async function shareOrCopy(data: { text: string; url?: string; title?: string }): Promise<ShareResult> {
  const nav = typeof navigator === "undefined" ? undefined : navigator;
  if (nav?.share && (!nav.canShare || nav.canShare(data))) {
    try { await nav.share(data); return "shared"; }
    catch (e) { if ((e as DOMException)?.name === "AbortError") return "cancelled"; }
  }
  try { await nav!.clipboard.writeText(data.url ? `${data.text} ${data.url}` : data.text); return "copied"; }
  catch { return "failed"; }
}

export const whatsappHref = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

/**
 * The sender's own gifts, kept only in this browser: the server never has the names, so the
 * "My gifts" list labels rows from here. Values are the link (which carries the names).
 */
const SENT = "santa-sent-gifts";
export type SentGift = { url: string; name: string; from: string; created: number };
export function readSentGifts(): Record<string, SentGift> {
  try {
    const value = JSON.parse(localStorage.getItem(SENT) ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
export function rememberSentGift(id: string, gift?: SentGift) {
  try {
    const all = readSentGifts();
    if (gift) all[id] = gift; else all[id] ??= { url: "", name: "", from: "", created: Date.now() };
    // Keep the most recent 50 only.
    const recent = Object.entries(all).sort((a, b) => b[1].created - a[1].created).slice(0, 50);
    localStorage.setItem(SENT, JSON.stringify(Object.fromEntries(recent)));
  } catch { /* Storage may be unavailable; the list then shows ids only. */ }
}
export function forgetSentGifts() { try { localStorage.removeItem(SENT); } catch { /* ignore */ } }

/**
 * The form survives the sign-in round trip. An emailed link may open in a new tab, so the draft
 * is kept in this browser's local storage for 30 minutes at most and removed once used.
 */
const DRAFT = "santa-gift-draft";
export const GIFT_HISTORY_DRAFT = "santa-gift-history-draft";
const DRAFT_MS = 30 * 60_000;
export function saveDraft(draft: unknown, now = Date.now(), key = DRAFT) {
  try { localStorage.setItem(key, JSON.stringify({ saved: now, draft })); return true; } catch { return false; }
}
export function takeDraft<T>(now = Date.now(), key = DRAFT): T | null {
  const value = peekDraft<T>(now, key);
  try { localStorage.removeItem(key); } catch { /* ignore */ }
  return value;
}
/** Read the draft without using it up (an emailed link may still need it). */
export function peekDraft<T>(now = Date.now(), key = DRAFT): T | null {
  try {
    const raw = localStorage.getItem(key);
    const value = raw ? JSON.parse(raw) as { saved?: unknown; draft?: T } : null;
    return value && typeof value.saved === "number" && now - value.saved <= DRAFT_MS && value.draft ? value.draft : null;
  } catch { return null; }
}
export function hasDraft() { try { return localStorage.getItem(DRAFT) !== null; } catch { return false; } }
