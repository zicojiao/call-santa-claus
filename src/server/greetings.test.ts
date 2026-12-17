import { describe, expect, it } from "vitest";
import { failureMessage, greetingFor, joinNames } from "./greetings";
import { characterConversation } from "./character-conversation";

describe("spoken greetings", () => {
  it("keeps the existing English openings", () => {
    expect(greetingFor("santa", "en", [], false)).toBe("Ho ho ho! What would you like for Christmas?");
    expect(greetingFor("santa", "en", ["Mia", "Leo"], true)).toBe("Ho ho ho! Hello Mia and Leo! What are you most excited about this Christmas?");
    expect(greetingFor("comet", "en", [], false)).toBe("Hello! Comet here, your reindeer friend. Shall we imagine a snowy sleigh ride?");
    expect(greetingFor("mrs-claus", "en", [], false)).toMatch(/^Hello, dear! Mrs. Claus here\./);
    expect(greetingFor("mrs-claus", "en", ["Mia"], false)).toMatch(/^Hello Mia, dear!/);
  });
  it("opens in the selected conversation language", () => {
    expect(greetingFor("santa", "fr", ["Léa"], false)).toBe("Oh oh oh ! Bonjour Léa ! Qu’est-ce que tu aimerais pour Noël ?");
    expect(greetingFor("santa", "zh", ["小明"], false)).toBe("嚯嚯嚯！你好，小明！你圣诞节想要什么礼物呀？");
    expect(failureMessage("de")).toBe("Einen kleinen Moment, bitte.");
  });
  it("addresses several children in the plural with a natural name list", () => {
    expect(joinNames(["A", "B", "C"], "en")).toBe("A, B and C");
    expect(joinNames(["小明", "小红", "小刚"], "zh")).toBe("小明、小红和小刚");
    expect(greetingFor("santa", "de", ["Mia", "Leo"], false)).toBe("Ho ho ho! Hallo Mia und Leo! Was wünscht ihr euch zu Weihnachten?");
    expect(greetingFor("santa", "zh", ["小明", "小红"], false)).toBe("嚯嚯嚯！你们好，小明和小红！你们圣诞节想要什么礼物呀？");
    expect(greetingFor("comet", "zh", ["小明", "小红"], false)).toMatch(/^你们好，小明和小红！我是驯鹿彗星，你们的好朋友。/);
    expect(greetingFor("mrs-claus", "zh", ["小明", "小红"], false)).toMatch(/^你们好呀，小明和小红！/);
  });
  it("uses a single, gender-neutral form of address when no name is given", () => {
    expect(greetingFor("mrs-claus", "zh", [], false)).toBe("你好呀！我是圣诞老奶奶。我们是聊聊饼干，还是讲个圣诞小故事呢？");
    for (const language of ["es", "fr", "de", "it", "pt"] as const) {
      const text = greetingFor("mrs-claus", language, [], false) + greetingFor("comet", language, [], false);
      expect(text).not.toMatch(/amiguito|mon ami|mein Freund|amico mio|meu amigo|cariño|trésor|Schatz|tesoro|querido/);
    }
  });
  it("uses the shared greeting in the English-only agent configuration", () => {
    const { greeting } = characterConversation({ character: "santa", language: "en", children: [] });
    expect(greeting).toBe(greetingFor("santa", "en", [], false));
  });
});
