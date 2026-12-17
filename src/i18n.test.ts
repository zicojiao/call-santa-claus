import { describe, expect, it, vi } from "vitest";
import { createLocale, getDocumentLocale, defaultT, resolveLocale, matchLocale, loadLocaleResources } from "./i18n";
import { site } from "./lib/site";

describe("English-first localization", () => {
  it("falls back to English for unsupported languages or unloaded dictionaries", () => {
    expect(createLocale("ru").resolvedLanguage).toBe("en");
    expect(createLocale("ru").t("common.navCalls")).toBe("Calls");
  });
  it("renders a supported language once its dictionary is provided", async () => {
    const fr = createLocale("fr", await loadLocaleResources("fr"));
    expect(fr.resolvedLanguage).toBe("fr");
    expect(fr.t("common.navCalls")).toBe("Appels");
    // Keys a dictionary leaves out still fall back to English.
    expect(fr.t("languages.en")).toBe("English");
  });
  it("formats complete sentences with plural and dynamic values", () => {
    const { t } = createLocale();
    expect(t("feedback.callsRemaining", { count: 0 })).toBe("Daily allowance: 0 calls left. Available minutes are also required.");
    expect(t("feedback.callsRemaining", { count: 1 })).toBe("Daily allowance: 1 call left. Available minutes are also required.");
    expect(t("feedback.callsRemaining", { count: 2 })).toBe("Daily allowance: 2 calls left. Available minutes are also required.");
    expect(t("calls.callCharacter", { name: "Comet" })).toBe("Call Comet");
  });
  it("isolates per-render language state and translation resources", async () => {
    const first = createLocale();
    const second = createLocale();
    await first.changeLanguage("cimode");
    expect(first.t("common.navCalls")).toBe("common.navCalls");
    expect(second.t("common.navCalls")).toBe("Calls");
  });
  it("keeps the configured contact inbox across a site move", () => {
    expect(site.contactEmail).toBe("contact@example.com");
  });
});

 it("keeps SSR documents isolated while reusing the browser locale", async () => {
   expect(getDocumentLocale()).not.toBe(getDocumentLocale());
   vi.stubGlobal("window", {});
   try {
     const document = getDocumentLocale();
     expect(getDocumentLocale()).toBe(document);
     await document.changeLanguage("cimode");
     expect(defaultT("common.navCalls")).toBe("Calls");
     await document.changeLanguage("en");
   } finally { vi.unstubAllGlobals(); }
 });

describe("website locale negotiation", () => {
  it("prefers an explicit cookie over browser languages", () => {
    expect(resolveLocale("ja", "fr-FR,fr;q=0.9")).toBe("ja");
    expect(resolveLocale("en", "de-DE")).toBe("en");
  });
  it("honours Accept-Language order and quality values", () => {
    expect(resolveLocale(undefined, "ru-RU,ru;q=0.9,de;q=0.8,en;q=0.7")).toBe("de");
    expect(resolveLocale(undefined, "en;q=0.5,ko;q=0.9")).toBe("ko");
    expect(resolveLocale("xx", "*")).toBe("en");
    expect(resolveLocale(undefined, undefined)).toBe("en");
  });
  it("maps regional and script variants", () => {
    expect(matchLocale("zh-Hant-HK")).toBe("zh-TW");
    expect(matchLocale("zh-HK")).toBe("zh-TW");
    expect(matchLocale("zh-SG")).toBe("zh-CN");
    expect(matchLocale("zh")).toBe("zh-CN");
    expect(matchLocale("pt-PT")).toBe("pt-BR");
    expect(matchLocale("es-419")).toBe("es");
    expect(matchLocale("fr_CA")).toBe("fr");
    expect(matchLocale("hi-IN")).toBe("hi");
    expect(matchLocale("bn-BD")).toBe("bn");
    expect(matchLocale("bn-IN")).toBe("bn");
    expect(matchLocale("id-ID")).toBe("id");
    expect(matchLocale("sv")).toBeUndefined();
  });
});
