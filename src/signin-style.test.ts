import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./gift.css", import.meta.url), "utf8");
const signIn = css.slice(css.indexOf("/* Gift sign-in"), css.indexOf("/* Link ready */"));

describe("gift sign-in dialog styling", () => {
  it("only animates the snowfall when the visitor allows motion", () => {
    const motionBlocks = [...signIn.matchAll(/@media \(prefers-reduced-motion: no-preference\) \{([^}]*\})/g)].map(m => m[1]);
    const withoutMotionBlocks = signIn.replace(/@media \(prefers-reduced-motion: no-preference\) \{[^}]*\}\s*\}/g, "");
    expect(motionBlocks.join("")).toContain("animation: signin-snow");
    expect(withoutMotionBlocks).not.toMatch(/animation\s*:/);
  });

  it("keeps the header artwork small so the dialog opens quickly", () => {
    expect(signIn).toContain('url("/decor/pine-garland-v2-720.avif")');
    // Santa's portrait (GiftSignIn) and the garland are AVIFs of a few KB each.
    for (const asset of ["public/images/santa-192-v2.avif", "public/decor/pine-garland-v2-720.avif"])
      expect(statSync(new URL(`../${asset}`, import.meta.url)).size).toBeLessThan(30_000);
  });
});
