import { afterEach, it, expect, vi } from "vitest";
import { returnPath } from "./auth-client";
import { hasDraft, saveDraft, takeDraft } from "./gift-share";
import { supportedLocales } from "./ui-locales";
import { localizedPath, splitLocalePath } from "./locale-path";

afterEach(() => vi.unstubAllGlobals());
it("restores the form once after a same-origin OAuth or mail callback and expires stale drafts", () => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", { setItem: (k: string, v: string) => storage.set(k, v), getItem: (k: string) => storage.get(k) ?? null, removeItem: (k: string) => storage.delete(k) });
  vi.stubGlobal("location", new URL("https://example.test/fr"));
  const draft = { name: "Lily", from: "May", lang: "fr" };
  expect(saveDraft(draft, 0)).toBe(true);
  expect(hasDraft()).toBe(true);
  expect(returnPath("/fr", "?ref=abc", "#send-a-call")).toBe("https://example.test/fr?ref=abc&resume=gift#send-a-call");
  expect(takeDraft(100)).toEqual(draft);
  expect(takeDraft(200)).toBeNull();
  saveDraft(draft, 0);
  expect(takeDraft(1800001)).toBeNull();
});
it("keeps call and recipient routes in each supported locale", () => {
  for (const locale of supportedLocales) for (const path of ["/", "/call", "/gift", "/minutes", "/parents", "/how-it-works"]) {
    expect(splitLocalePath(localizedPath(locale, path))).toEqual({ locale, path });
  }
});
