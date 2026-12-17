import { createInstance, type i18n as I18n, type Resource, type TFunction } from "i18next";
import en from "./locales/en.json";

import { defaultLocale, supportedLocales, type UiLocale } from "./lib/ui-locales";
export { defaultLocale, supportedLocales, uiLocales, type UiLocale } from "./lib/ui-locales";
export const LOCALE_COOKIE = "ui_lang";

export function isUiLocale(value: unknown): value is UiLocale {
  return typeof value === "string" && (supportedLocales as string[]).includes(value);
}

/** Map any BCP 47 tag to the closest supported UI locale, or undefined. */
export function matchLocale(tag: string | undefined | null): UiLocale | undefined {
  if (!tag) return undefined;
  const lower = tag.trim().toLowerCase().replace(/_/g, "-");
  if (!lower) return undefined;
  const exact = supportedLocales.find(code => code.toLowerCase() === lower);
  if (exact) return exact;
  const [base, ...rest] = lower.split("-");
  if (base === "zh") {
    // Traditional script or regions that use it; everything else is Simplified.
    return rest.some(part => ["hant", "tw", "hk", "mo"].includes(part)) ? "zh-TW" : "zh-CN";
  }
  if (base === "pt") return "pt-BR";
  return supportedLocales.find(code => code === base);
}

/** Pick a locale from an explicit cookie value, then an Accept-Language header. */
export function resolveLocale(cookie?: string | null, acceptLanguage?: string | null): UiLocale {
  if (isUiLocale(cookie)) return cookie;
  const ranked = (acceptLanguage ?? "")
    .split(",")
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map(p => p.trim()).find(p => p.startsWith("q="));
      const weight = q ? Number(q.slice(2)) : 1;
      return { tag, weight: Number.isFinite(weight) ? weight : 0, index };
    })
    .filter(item => item.tag && item.tag !== "*" && item.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.index - b.index);
  for (const { tag } of ranked) {
    const match = matchLocale(tag);
    if (match) return match;
  }
  return defaultLocale;
}

// Non-English dictionaries are separate chunks, so a page only downloads the one it shows.
const loaders = import.meta.glob<{ default: Resource }>(["./locales/*.json", "!./locales/en.json"]);
const loaded = new Map<string, Resource>([[defaultLocale, en as unknown as Resource]]);
export async function loadLocaleResources(locale: UiLocale): Promise<Resource> {
  const cached = loaded.get(locale);
  if (cached) return cached;
  const loader = loaders[`./locales/${locale}.json`];
  if (!loader) return loaded.get(defaultLocale)!;
  const resources = (await loader()).default;
  loaded.set(locale, resources);
  return resources;
}

// Bundled resources initialize synchronously. Each document gets its own instance.
export function createLocale(locale: string = defaultLocale, resources?: Resource) {
  const instance = createInstance();
  const lng = isUiLocale(locale) ? locale : defaultLocale;
  const bundles: Resource = { en: { translation: en } };
  const extra = resources ?? (lng === defaultLocale ? undefined : loaded.get(lng));
  if (lng !== defaultLocale && extra) bundles[lng] = { translation: extra };
  void instance.init({
    resources: bundles,
    lng: lng !== defaultLocale && !extra ? defaultLocale : lng,
    supportedLngs: [...supportedLocales],
    fallbackLng: defaultLocale,
    load: "currentOnly",
    initAsync: false,
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return instance;
}
// Fixed-English metadata, server prompts and API messages stay independent of the UI language.
const fixedEnglish = createLocale();
export const defaultT = fixedEnglish.getFixedT(defaultLocale);

// Reuse one initialized instance in the browser document. SSR requests still
// receive separate instances, so language state never crosses requests.
let browserLocale: I18n | undefined;
export function getDocumentLocale(locale: string = defaultLocale, resources?: Resource) {
  if (typeof window === "undefined") return createLocale(locale, resources);
  browserLocale ??= createLocale(locale, resources);
  return browserLocale;
}

// Head tags need a fixed translator for the page language, outside React.
const fixedTranslators = new Map<UiLocale, TFunction>([[defaultLocale, defaultT]]);
export function fixedT(locale: UiLocale, resources?: Resource): TFunction {
  let t = fixedTranslators.get(locale);
  if (!t) {
    const instance = createLocale(locale, resources);
    t = instance.getFixedT(instance.resolvedLanguage ?? defaultLocale);
    // Only cache a real dictionary; a missing one falls back to English this time.
    if (instance.resolvedLanguage === locale) fixedTranslators.set(locale, t);
  }
  return t;
}
