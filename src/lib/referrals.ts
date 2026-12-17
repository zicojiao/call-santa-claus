import { site } from "./site";
import { splitLocalePath } from "./locale-path";
import { isShortGiftPath } from "./short-id";

export type ReferralPlacement = "header" | "footer" | "call_capacity";

export function referralPath(pathname: string) {
  const path = pathname.split(/[?#]/, 1)[0].replace(/\/+$/, "") || "/";
  return isShortGiftPath(splitLocalePath(path).path) ? "/gift" : path;
}

export function referralPage(pathname: string) {
  // Only known public route names enter analytics; never forward user input or queries.
  const path = referralPath(pathname);
  return Object.hasOwn(site.referral.pages, path)
    ? site.referral.pages[path as keyof typeof site.referral.pages]
    : "other";
}

export function recipesHref(pathname: string, placement: ReferralPlacement, qa = false): string {
  const url = new URL(site.recipesUrl);
  url.searchParams.set("utm_source", qa ? site.referral.qaSource : site.referral.source);
  url.searchParams.set("utm_medium", site.referral.medium);
  url.searchParams.set("utm_campaign", qa ? site.referral.qaCampaign : site.referral.campaign);
  url.searchParams.set("utm_content", `${referralPage(pathname)}_${placement}`);
  return url.href;
}
