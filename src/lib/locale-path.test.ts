import { describe, expect, it } from "vitest";
import { localizedPath, splitLocalePath } from "./locale-path";

describe("website language URLs", () => {
  it("keeps English at the root and gives other languages a lowercase prefix", () => {
    expect(localizedPath("en", "/how-it-works")).toBe("/how-it-works");
    expect(localizedPath("fr", "/")).toBe("/fr");
    expect(localizedPath("pt-BR", "/privacy")).toBe("/pt-br/privacy");
    expect(localizedPath("zh-TW", "/terms")).toBe("/zh-tw/terms");
  });
  it("reads the language back from a public path", () => {
    expect(splitLocalePath("/zh-cn/how-it-works")).toEqual({ locale: "zh-CN", path: "/how-it-works" });
    expect(splitLocalePath("/de")).toEqual({ locale: "de", path: "/" });
    expect(splitLocalePath("/de/")).toEqual({ locale: "de", path: "/" });
    expect(splitLocalePath("/how-it-works")).toEqual({ locale: "en", path: "/how-it-works" });
    // Unknown or wrongly cased prefixes are ordinary paths (and 404), not languages.
    expect(splitLocalePath("/en/terms")).toEqual({ locale: "en", path: "/en/terms" });
    expect(splitLocalePath("/FR")).toEqual({ locale: "en", path: "/FR" });
    expect(splitLocalePath("/sv/terms")).toEqual({ locale: "en", path: "/sv/terms" });
  });
});
