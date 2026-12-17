import type { Resource } from "i18next";
import en from "../locales/en.json";
import { defaultLocale, fixedT, isUiLocale, supportedLocales, type UiLocale } from "../i18n";
import { site, pageUpdated } from "./site";
import { hreflangFor, localeSegment, localizedPath, ogLocaleFor } from "./locale-path";
import type { SharedGiftData } from "./shared-gift";
export type PageKey = keyof typeof en.seo;
/** The part of TanStack's head context we read: the root loader's page language. */
export type HeadContext = { matches?: ReadonlyArray<{ loaderData?: unknown }> };

export function headLocale(ctx?: HeadContext): { locale: UiLocale; resources?: Resource } {
  const data = ctx?.matches?.[0]?.loaderData as { locale?: unknown; resources?: Resource } | undefined;
  return isUiLocale(data?.locale) ? { locale: data.locale, resources: data.resources } : { locale: defaultLocale };
}
export const absoluteUrl = (locale: UiLocale, path: string) => new URL(localizedPath(locale, path), site.origin).href;
export const productDocPath = (locale: UiLocale) => `/docs/product${locale === defaultLocale ? "" : `.${localeSegment(locale)}`}.md`;

/** Generic share image of a page language (scripts/build-og-images.mjs). */
export const ogImageFor = (locale: UiLocale) => `${site.origin}/brand/og/${localeSegment(locale)}.jpg?v=santa-video-gift-v2`;

/**
 * Head of a short gift link: a personal preview (child's first name and the sender only), never
 * indexed. Failed lookups fall back to the generic gift page head.
 */
export function giftLinkHead(data: SharedGiftData | undefined) {
  if (!data?.ok) return { meta: [...pageHead("gift").meta.filter(m => !("name" in m && m.name === "robots")), { name: "robots", content: "noindex, nofollow" }], links: [] };
  const { preview } = data;
  const locale = isUiLocale(preview.lang) ? preview.lang : defaultLocale;
  return {
    meta: [
      { title: preview.title }, { name: "description", content: preview.description },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: preview.title }, { property: "og:description", content: preview.description },
      { property: "og:type", content: "website" }, { property: "og:url", content: preview.url },
      { property: "og:site_name", content: "Call Santa Claus" }, { property: "og:locale", content: ogLocaleFor(locale) },
      { property: "og:image", content: preview.image }, { property: "og:image:secure_url", content: preview.image },
      { property: "og:image:type", content: "image/jpeg" },
      { property: "og:image:width", content: "1200" }, { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: preview.imageAlt },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: preview.title }, { name: "twitter:description", content: preview.description },
      { name: "twitter:image", content: preview.image }, { name: "twitter:image:alt", content: preview.imageAlt },
    ],
    links: [],
  };
}

export function blessingShareHead(ctx: HeadContext) {
  const { locale, resources } = headLocale(ctx);
  const t = fixedT(locale, resources);
  const title = t("gift.blessing.shareTitle");
  const description = t("gift.blessing.shareDescription") + " · powered by agora";
  const url = absoluteUrl(locale, "/blessing");
  const image = new URL(`/brand/og/blessing-${localeSegment(locale)}.jpg`, site.origin).href;
  return {
    meta: [
      { title }, { name: "description", content: description }, { name: "robots", content: "noindex, follow" },
      { property: "og:type", content: "website" }, { property: "og:url", content: url },
      { property: "og:site_name", content: t("common.callSantaClaus") }, { property: "og:locale", content: ogLocaleFor(locale) },
      { property: "og:title", content: title }, { property: "og:description", content: description },
      { property: "og:image", content: image }, { property: "og:image:alt", content: title },
      { property: "og:image:type", content: "image/jpeg" },
      { property: "og:image:width", content: "1200" }, { property: "og:image:height", content: "630" },
      { name: "twitter:card", content: "summary_large_image" }, { name: "twitter:title", content: title },
      { name: "twitter:description", content: description }, { name: "twitter:image", content: image },
      { name: "twitter:image:alt", content: title },
    ],
    links: [{ rel: "canonical", href: url }],
  };
}

export function pageHead(key: PageKey, ctx?: HeadContext) {
  const { locale, resources } = headLocale(ctx);
  const t = fixedT(locale, resources);
  const page = en.seo[key];
  const title = t(`seo.${key}.title`), description = t(`seo.${key}.description`);
  const shareTitle = key === "home" ? t("seo.home.shareTitle") : title;
  const shareDescription = key === "home" ? t("seo.home.shareDescription") : description;
  const url = absoluteUrl(locale, page.path);
  const brand = t("common.callSantaClaus"), image = ogImageFor(locale);
  const language = hreflangFor(locale);
  // Every translation of an indexable page lists all versions, itself included, plus x-default.
  const alternates = page.index ? [
    ...supportedLocales.map(l => ({ rel: "alternate", hrefLang: hreflangFor(l), href: absoluteUrl(l, page.path) })),
    { rel: "alternate", hrefLang: "x-default", href: absoluteUrl(defaultLocale, page.path) },
  ] : [];
  const website = { "@type": "WebSite", "@id": `${site.origin}/#website`, url: `${site.origin}/`, name: brand, inLanguage: supportedLocales.map(hreflangFor) };
  // The help page is itself the FAQ page; other pages are plain WebPages.
  const faq = key === "how" ? (t("publicContent.faq", { returnObjects: true }) as { question: string; answer: string }[]) : undefined;
  const webpage = { "@type": faq ? "FAQPage" : "WebPage", "@id": `${url}#webpage`, url, name: title, description, inLanguage: language, isPartOf: { "@id": website["@id"] }, dateModified: pageUpdated(page.path),
    ...(faq ? { mainEntity: faq.map(item => ({ "@type": "Question", name: item.question, acceptedAnswer: { "@type": "Answer", text: item.answer } })) } : {}) };
  const graph: object[] = [website, webpage];
  if (key === "home") graph.push({ "@type": "WebApplication", "@id": `${url}#app`, url, name: brand, description, applicationCategory: "EntertainmentApplication", browserRequirements: t("meta.browserRequirements"), image, inLanguage: language });
  return {
    meta: [
      { title }, { name: "description", content: description },
      { name: "robots", content: page.index && !import.meta.env.SANTA_GIFT_PREVIEW ? "index, follow" : "noindex, follow" },
      { property: "og:title", content: shareTitle }, { property: "og:description", content: shareDescription },
      { property: "og:type", content: "website" }, { property: "og:url", content: url },
      { property: "og:site_name", content: brand },
      { property: "og:locale", content: ogLocaleFor(locale) },
      { property: "og:image", content: image },
      { property: "og:image:type", content: "image/jpeg" },
      { property: "og:image:width", content: "1200" }, { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: t("meta.shareAlt") },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: shareTitle }, { name: "twitter:description", content: shareDescription },
      { name: "twitter:image", content: image },
      { name: "twitter:image:alt", content: t("meta.shareAlt") },
    ],
    links: [
      { rel: "canonical", href: url }, ...alternates,
      ...(key === "how" ? [{ rel: "alternate", type: "text/markdown", href: `${site.origin}${productDocPath(locale)}` }] : []),
    ],
    scripts: page.index ? [{ type: "application/ld+json", children: JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c") }] : [],
  };
}
