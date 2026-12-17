import { LOCALE_COOKIE, resolveLocale, type UiLocale } from "../i18n";

/** This browser's preferred website language: an explicit choice first, then browser languages. */
export function preferredLocale(): UiLocale {
  const cookie = document.cookie.split("; ").find(part => part.startsWith(`${LOCALE_COOKIE}=`))?.slice(LOCALE_COOKIE.length + 1);
  return resolveLocale(cookie, navigator.languages?.join(",") || navigator.language);
}

/** Remember an explicit website-language choice for a year. */
export function rememberLocale(locale: UiLocale) {
  try {
    document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  } catch {}
}
