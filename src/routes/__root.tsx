import { LaunchScreen } from "../components/LaunchScreen";
import launchImages from "../lib/launch-images.json";
import { iosAppMeta } from "../lib/app-chrome";
import "../app-chrome.css";
import { ProductToaster } from "../components/ProductToaster";
import { PwaProvider } from "../components/PwaSupport";
import { defaultLocale, fixedT, getDocumentLocale, loadLocaleResources, type UiLocale } from "../i18n";
import { I18nextProvider, useTranslation } from "react-i18next";
import { preferredLocale } from "../lib/request-locale";
import { localizedPath } from "../lib/locale-path";
import { headLocale } from "../lib/seo";
import { createRootRouteWithContext, HeadContent, Link, Scripts, useLocation } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { Shell } from "../components/App";
import "../styles.css";
import "../christmas.css";
import "../pwa.css";
import "../ui.css";
export const Route = createRootRouteWithContext<{ locale: () => UiLocale }>()({
  // The URL prefix picks the page language; the active dictionary is
  // serialized with the SSR payload so hydration renders the same text.
  loader: async ({ context }) => {
    const locale = context.locale();
    return { locale, resources: locale === "en" ? undefined : await loadLocaleResources(locale) };
  },
  staleTime: Infinity,
  shouldReload: false,
  head: ctx => {
    const { locale, resources } = headLocale(ctx);
    const t = fixedT(locale, resources);
    return {
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      { title: t("meta.callSantaClausALittleChristmasMagic") },
      {
        name: "description",
        content: t("meta.makeALittleChristmasMagicPersonalizedConversations"),
      },
      { name: "theme-color", content: "#123d2f" },
      ...iosAppMeta,
    ],
    links: [
      ...launchImages.map(({ href, media }) => ({ rel: "apple-touch-startup-image", href, media })),
      { rel: "icon", href: "/favicon.ico", sizes: "any" },
      {
        rel: "icon",
        href: "/brand/icon-96.png",
        type: "image/png",
        sizes: "96x96",
      },
      {
        rel: "apple-touch-icon",
        href: "/brand/icon-180.png",
        sizes: "180x180",
      },
      { rel: "manifest", href: "/manifest.webmanifest" },
      ...[
        "fraunces-normal-en-v1",
        "fraunces-italic-en-v1",
        "nunito-sans-en-v1",
      ].map((font) => ({
        rel: "preload",
        href: `/fonts/${font}.woff2`,
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous" as const,
      })),
    ],
  };
  },
  shellComponent: Document,
  notFoundComponent: NotFound,
});
function NotFound() {
  const { t } = useTranslation();
  return (
    <main className="empty">
      <h1>{t("meta.thisPathIsALittleSnowy")}</h1>
      <Link className="button secondary" to="/">{t("meta.backToTheNorthPole")}</Link>
    </main>
  );
}
const PAGE_PATHS = new Set(["/", "/how-it-works", "/privacy", "/terms"]);
function Document({ children }: { children: ReactNode }) {
  const data = Route.useLoaderData();
  const [i18n] = useState(() => getDocumentLocale(data?.locale, data?.resources));
  const path = useLocation({ select: location => location.pathname });
  // The English root URLs act as x-default: a visitor arriving from outside the site
  // whose browser prefers (or chose) another language goes to that translation.
  // Navigation within the site, unknown paths and translated URLs are never redirected,
  // so English stays reachable even when the language cookie cannot be stored.
  useEffect(() => {
    if (data?.locale !== defaultLocale || !PAGE_PATHS.has(path)) return;
    try { if (document.referrer && new URL(document.referrer).origin === location.origin) return; } catch {}
    const preferred = preferredLocale();
    if (preferred !== defaultLocale) location.replace(localizedPath(preferred, path) + location.search + location.hash);
  }, [data?.locale]);
  return (
    <html lang={i18n.resolvedLanguage}>
      <head>
        <HeadContent />
      </head>
      <body>
        <I18nextProvider i18n={i18n}>
          {path === "/gift-replay" ? children : <>
            {path !== "/gift" && !path.startsWith("/gift/") && <LaunchScreen />}
            <PwaProvider>
              <ProductToaster />
              <Shell>{children}</Shell>
            </PwaProvider>
          </>}
        </I18nextProvider>
        <Scripts />
      </body>
    </html>
  );
}
