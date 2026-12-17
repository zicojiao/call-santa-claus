import { defaultLocale, supportedLocales, type UiLocale } from "./ui-locales.ts";

// English lives at the root; every other website language gets its own URL prefix
// (/fr, /pt-br, /zh-tw, …) so search engines can index each translation.
export const localeSegment = (locale: UiLocale) => locale.toLowerCase();
const bySegment = new Map(supportedLocales.filter(l => l !== defaultLocale).map(l => [localeSegment(l), l] as const));

/** Split a public pathname into its website language and the internal route path. */
export function splitLocalePath(pathname: string): { locale: UiLocale; path: string } {
  const match = /^\/([^/]+)(\/.*)?$/.exec(pathname);
  const locale = match ? bySegment.get(match[1]) : undefined;
  return locale ? { locale, path: match![2] || "/" } : { locale: defaultLocale, path: pathname };
}

/** Public pathname of an internal route path in a website language. */
export function localizedPath(locale: UiLocale, path: string) {
  if (locale === defaultLocale) return path;
  return `/${localeSegment(locale)}${path === "/" ? "" : path}`;
}

/** hreflang uses script subtags for Chinese so Simplified/Traditional readers outside CN/TW match too. */
export const hreflangFor = (locale: UiLocale) => ({ "zh-CN": "zh-Hans", "zh-TW": "zh-Hant" } as Record<string, string>)[locale] ?? locale;

const ogLocales: Record<UiLocale, string> = {
  en: "en_US", es: "es_ES", fr: "fr_FR", de: "de_DE", it: "it_IT", "pt-BR": "pt_BR", nl: "nl_NL",
  pl: "pl_PL", ja: "ja_JP", ko: "ko_KR", "zh-CN": "zh_CN", "zh-TW": "zh_TW", hi: "hi_IN", bn: "bn_BD", id: "id_ID",
};
export const ogLocaleFor = (locale: UiLocale) => ogLocales[locale];
