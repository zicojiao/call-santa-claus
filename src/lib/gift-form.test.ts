import { describe, expect, it } from "vitest";
import { GIFT_RELATIONS, relationWord, restoreRelation } from "./gift-form";
import { giftProblems, giftScript, normalizeGift, type Translate } from "./gift";
import { createLocale, loadLocaleResources, supportedLocales } from "../i18n";

const translator = async (locale: (typeof supportedLocales)[number]) => {
  const instance = createLocale(locale, await loadLocaleResources(locale));
  return instance.getFixedT(locale) as unknown as Translate;
};

describe("relationship chips", () => {
  it("say the chip in the gift's language and keep the sender's own words for 'other'", async () => {
    expect(relationWord("grandma", "", await translator("es"))).toBe("Abuela");
    expect(relationWord("grandma", "", await translator("ja"))).toBe("おばあちゃん");
    expect(relationWord("other", "Godmother", await translator("en"))).toBe("Godmother");
    expect(relationWord("", "ignored", await translator("en"))).toBe("");
  });

  it("restore after sign-in, including drafts saved before chips existed", () => {
    expect(restoreRelation({ draft: { relation: "" }, relationChoice: "dad" })).toEqual({ choice: "dad", custom: "" });
    expect(restoreRelation({ draft: { relation: "Godmother" }, relationChoice: "other" })).toEqual({ choice: "other", custom: "Godmother" });
    expect(restoreRelation({ draft: { relation: "Grandmother" } })).toEqual({ choice: "other", custom: "Grandmother" });
    expect(restoreRelation({ draft: {} })).toEqual({ choice: "", custom: "" });
    expect(restoreRelation({ draft: { relation: "x" }, relationChoice: "bogus" as never })).toEqual({ choice: "other", custom: "x" });
  });

  for (const locale of supportedLocales) it(`${locale}: every chip word passes the gift rules and reads in the script`, async () => {
    const t = await translator(locale);
    for (const relation of GIFT_RELATIONS) {
      const word = relationWord(relation, "", t);
      expect(word, relation).not.toMatch(/^gift\./);
      const gift = normalizeGift({ name: "Lily", from: "May", relation: word, topic: "wish", detail: "", occasion: "christmas", lang: locale });
      expect(giftProblems(gift), `${locale} ${relation}`).toEqual([]);
      expect(giftScript(t, gift)).toContain(word);
    }
  });
});
