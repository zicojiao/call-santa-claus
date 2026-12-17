import { describe, expect, it } from "vitest";
import { recipesHref, referralPath } from "./referrals";
import { site } from "./site";

describe("Agora referral attribution", () => {
  it("distinguishes every route and placement while preserving the destination", () => {
    const links = new Set<string>();
    for (const [path, page] of Object.entries(site.referral.pages)) {
      for (const placement of ["header", "footer"] as const) {
        const url = new URL(recipesHref(path, placement));
        expect(url.origin + url.pathname).toBe(site.recipesUrl);
        expect(Object.fromEntries(url.searchParams)).toEqual({
          utm_source: "call_santa_claus_template", utm_medium: "referral",
          utm_campaign: "agora_recipes", utm_content: `${page}_${placement}`,
        });
        links.add(url.href);
      }
    }
    expect(links.size).toBe(10);
  });
  it("never forwards visitor query values or unknown paths", () => {
    expect(referralPath("/fr/gift/K7M4R?g=private#detail")).toBe("/gift");
    expect(recipesHref("/fr/gift/K7M4R", "header")).toBe(recipesHref("/gift", "header"));
    expect(recipesHref("/minutes/?name=private#detail", "header")).toBe(recipesHref("/minutes", "header"));
    expect(new URL(recipesHref("/private-person", "footer")).searchParams.get("utm_content")).toBe("other_footer");
    expect(new URL(recipesHref("/constructor", "header")).searchParams.get("utm_content")).toBe("other_header");
  });
});
