import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createLocale, supportedLocales } from "../i18n";
import { giftScript, type Gift, type Translate } from "./gift";

const translator = (locale: string): Translate => {
  const resources = locale === "en" ? undefined : JSON.parse(readFileSync(join(__dirname, `../locales/${locale}.json`), "utf8"));
  const i18n = createLocale(locale, resources);
  return i18n.getFixedT(locale) as unknown as Translate;
};
const gift = (patch: Partial<Gift> = {}): Gift => ({ name: "Lily", from: "Rose", relation: "Grandma", topic: "wish", detail: "a red bike", occasion: "christmas", lang: "en", ...patch });

describe("sender wording in Santa's greeting", () => {
  it("introduces the sender naturally, then uses the relation alone", () => {
    const script = giftScript(translator("en"), gift());
    expect(script).toContain("Your Grandma Rose asked me to give you a very special call.");
    expect(script).toContain("Grandma tells me you’re wishing for a red bike.");
    expect(script).not.toMatch(/Rose,? \(?Grandma|\(Grandma\)/);
  });
  it("uses only the name when there is no relation", () => {
    const script = giftScript(translator("en"), gift({ relation: "" }));
    expect(script).toContain("Rose asked me to give you a very special call.");
    expect(script).toContain("Rose tells me you’re wishing for a red bike.");
    expect(script).not.toContain("Your");
  });
  it("puts the name before the relation in Japanese, like Korean and Chinese", () => {
    const script = giftScript(translator("ja"), gift({ lang: "ja", relation: "おばあちゃん" }));
    expect(script).toContain("Roseおばあちゃん");
    expect(script).not.toContain("おばあちゃんのRose");
  });
  it("uses one Japanese honorific: さん with a name only, none after a relation", () => {
    const t = translator("ja");
    const withRelation = giftScript(t, gift({ lang: "ja", relation: "おばあちゃん" }));
    expect(withRelation).toContain("Roseおばあちゃんから");
    expect(withRelation).not.toMatch(/おばあちゃん\s*さん/);
    const nameOnly = giftScript(t, gift({ lang: "ja", relation: "" }));
    expect(nameOnly).toContain("Roseさんから");
    expect(nameOnly).not.toMatch(/さん\s*さん/);
  });
  it("keeps さん on every later Japanese mention of a name-only sender, and the relation alone otherwise", () => {
    const t = translator("ja");
    for (const topic of ["wish", "proud", "cheer"] as const) {
      const nameOnly = giftScript(t, gift({ lang: "ja", relation: "", topic }));
      expect(nameOnly.match(/Rose/g)).toHaveLength(nameOnly.match(/Roseさん/g)!.length);
      expect(nameOnly).not.toMatch(/Rose\s*は|さん\s*さん/);
      const withRelation = giftScript(t, gift({ lang: "ja", relation: "おばあちゃん", topic }));
      expect(withRelation.match(/Rose/g)).toHaveLength(1);
      expect(withRelation).not.toMatch(/おばあちゃん\s*さん/);
    }
  });
  it.each(supportedLocales)("%s adds no second honorific or title to the sender", locale => {
    const t = translator(locale);
    const relations: Record<string, string> = { ko: "할머니", "zh-CN": "奶奶", "zh-TW": "奶奶", ja: "おばあちゃん" };
    const relation = relations[locale] ?? "Grandma";
    for (const script of [giftScript(t, gift({ lang: locale, relation })), giftScript(t, gift({ lang: locale, relation: "" }))]) {
      // CJK honorifics attach to the next particle, so match them as substrings.
      expect(script).not.toMatch(new RegExp(`(Rose|${relation})\\s*(さん\\s*さん|おばあちゃん\\s*さん|님|씨|先生|女士|小姐)`, "u"));
      expect(script).not.toMatch(new RegExp(`(Rose|${relation})\\s+(Sr\\.|Sra\\.|Herr|Frau|Mme|M\\.|Signor|Pak|Bu|জি|जी)(?![\\p{L}])`, "u"));
    }
  });
  it.each(supportedLocales)("%s never reads the sender as 'name (relation)' or 'name, relation'", locale => {
    const t = translator(locale);
    const withRelation = giftScript(t, gift({ lang: locale }));
    expect(withRelation).not.toMatch(/Rose \(Grandma\)|Rose, Grandma|\{\{|\}\}/);
    expect(withRelation).toContain("Rose");
    expect(withRelation).toContain("Grandma");
    const plain = giftScript(t, gift({ lang: locale, relation: "" }));
    expect(plain).not.toContain("Grandma");
    expect(plain).not.toMatch(/\{\{|\}\}/);
  });
});
