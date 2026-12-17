import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import en from "./en.json";
import { supportedLocales } from "../i18n";

// SEO metadata is tested separately. Export-wide labels and call-language names use English.
const ENGLISH_ONLY = new Set(["seo", "machineReadable", "languages"]);
const PLURAL = /_(zero|one|two|few|many|other)$/;
type Json = string | Json[] | { [key: string]: Json };

function leaves(value: Json, path = ""): Map<string, string> {
  const out = new Map<string, string>();
  if (typeof value === "string") out.set(path, value);
  else if (Array.isArray(value)) value.forEach((v, i) => leaves(v, `${path}[${i}]`).forEach((s, k) => out.set(k, s)));
  else for (const [k, v] of Object.entries(value)) {
    if (!path && ENGLISH_ONLY.has(k)) continue;
    leaves(v, path ? `${path}.${k}` : k).forEach((s, key) => out.set(key, s));
  }
  return out;
}
// Character context variants (e.g. `voice.speaking_santa`) add articles some languages need.
const CONTEXT = /_(santa|mrs-claus|comet)$/;
const base = (key: string) => key.replace(PLURAL, "").replace(CONTEXT, "");
// Plural forms may spell out "1" instead of {{count}}, so count is not compared.
const tokens = (s: string) => [...s.matchAll(/\{\{\s*(\w+)\s*\}\}|<\/?(\w+)\/?>/g)].map(m => m[0].replace(/\s/g, "")).filter(t => t !== "{{count}}").sort();
const dir = __dirname;
const english = leaves(en as unknown as Json);

describe("UI translations", () => {
  const files = readdirSync(dir).filter(f => f.endsWith(".json") && f !== "en.json");
  it("ship one dictionary per supported non-English locale", () => {
    expect(files.map(f => f.replace(/\.json$/, "")).sort()).toEqual(supportedLocales.filter(l => l !== "en").sort());
  });
  for (const file of files) {
    const locale = file.replace(/\.json$/, "");
    const strings = leaves(JSON.parse(readFileSync(join(dir, file), "utf8")));
    // Counts in this app are small; require every category reachable for 0–100.
    const rules = new Intl.PluralRules(locale);
    const plurals = new Set(Array.from({ length: 101 }, (_, n) => rules.select(n)));
    it(`${locale} covers every English UI string`, () => {
      const have = new Set([...strings.keys()].map(base));
      expect([...english.keys()].map(base).filter(k => !have.has(k))).toEqual([]);
      expect([...strings.keys()].map(base).filter(k => !english.has(k) && ![...english.keys()].some(e => base(e) === k))).toEqual([]);
    });
    it(`${locale} translates every page title and description`, () => {
      const seo = JSON.parse(readFileSync(join(dir, file), "utf8")).seo ?? {};
      for (const key of Object.keys(en.seo)) for (const field of ["title", "description"]) {
        expect(typeof seo[key]?.[field], `seo.${key}.${field}`).toBe("string");
        expect(seo[key][field], `seo.${key}.${field}`).not.toBe((en.seo as unknown as Record<string, Record<string, string>>)[key][field]);
      }
    });
    it(`${locale} keeps placeholders, markup and plural forms`, () => {
      for (const [key, value] of strings) {
        expect(value.trim(), key).not.toBe("");
        const source = english.get(key) ?? [...english].find(([k]) => base(k) === base(key))?.[1];
        if (source !== undefined) expect(tokens(value), key).toEqual(tokens(source));
      }
      for (const key of new Set([...english.keys()].filter(k => PLURAL.test(k)).map(base)))
        for (const category of plurals) expect(strings.has(`${key}_${category}`), `${key}_${category}`).toBe(true);
    });
  }
});
