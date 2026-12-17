import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { defaultLocale, type UiLocale } from "./i18n";
import { localizedPath, splitLocalePath } from "./lib/locale-path";
// Created once per SSR request and once in the browser, so the captured locale
// never crosses requests. The URL prefix is the only source of the page language.
export function getRouter() {
  let locale: UiLocale = defaultLocale;
  return createRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: "intent",
    context: { locale: () => locale },
    rewrite: {
      input: ({ url }) => {
        const split = splitLocalePath(url.pathname);
        locale = split.locale;
        url.pathname = split.path;
        return url;
      },
      output: ({ url }) => {
        url.pathname = localizedPath(locale, url.pathname);
        return url;
      },
    },
  });
}
declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
