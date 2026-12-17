import en from "../locales/en.json";
import { localizedPath, splitLocalePath } from "./locale-path";
import { site } from "./site";
import { isShortGiftPath } from "./short-id";

const pagePaths = new Set<string>(Object.values(en.seo).map(page => page.path));

// Only known product pages and bounded campaign labels may enter analytics.
// Account identifiers, arbitrary query values, fragments and unknown paths do not.
export function analyticsPageUrl(href: string): string | null {
  try {
    const input = new URL(href, site.origin);
    // Short gift links count as the gift page; the link id never enters analytics.
    const { locale, path } = splitLocalePath(input.pathname);
    const shortGift = isShortGiftPath(path);
    if (input.origin !== site.origin || !(shortGift || pagePaths.has(path))) return null;
    const output = new URL(shortGift ? localizedPath(locale, "/gift") : input.pathname, site.origin);
    for (const key of ["utm_source", "utm_medium", "utm_campaign"]) {
      const value = input.searchParams.get(key);
      if (value && /^[a-zA-Z0-9_-]{1,80}$/.test(value)) output.searchParams.set(key, value);
    }
    return output.href;
  } catch {
    return null;
  }
}

export function analyticsReferrer(referrer: string): string {
  try {
    const url = new URL(referrer);
    if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
  } catch { /* An empty referrer is normal for a direct visit. */ }
  // A nonempty same-site value stops the SDK falling back to raw URL parameters.
  return site.origin;
}
