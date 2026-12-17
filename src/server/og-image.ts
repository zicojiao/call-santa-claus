/**
 * The 1200×630 share image for a gift link, and the generic site images built from the same
 * template (scripts/build-og-images.mjs). The art (sky, village, Santa, logo) is a prebuilt JPEG
 * (scripts/build-og-art.mjs); this module lays the text over it as a Takumi node tree. Takumi shapes
 * Arabic, Devanagari and Bengali correctly and falls back per character across the bundled fonts.
 *
 * Pure data only, so tests and the build script use it without the Worker runtime.
 */
import type { Node } from "@takumi-rs/helpers";
import type { Renderer } from "@takumi-rs/wasm";

export const OG_WIDTH = 1200, OG_HEIGHT = 630;
/** Name of the art image in a render's `images` list. */
export const OG_ART = "og-art";

/** Bundled TTFs under /og/fonts/ (scripts/build-og-fonts.py). The Latin ones are always loaded. */
export const OG_BASE_FONTS = ["Fraunces-Bold.ttf", "NunitoSans-ExtraBold.ttf"] as const;
const SCRIPT_FONTS: [RegExp, string][] = [
  [/[Ͱ-ϿЀ-ԯɐ-ʯ]/u, "NotoSans-Bold.ttf"],
  [/[぀-ヿ㐀-䶿一-鿿豈-﫿　-〿＀-￯]/u, "NotoSansCJK-Bold.ttf"],
  [/[가-힣ᄀ-ᇿ㄰-㆏]/u, "NotoSansKR-Bold.ttf"],
  [/[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/u, "NotoSansArabic-Bold.ttf"],
  [/[֐-׿יִ-ﭏ]/u, "NotoSansHebrew-Bold.ttf"],
  [/[ऀ-ॿ꣠-ꣿ]/u, "NotoSansDevanagari-Bold.ttf"],
  [/[ঀ-৿]/u, "NotoSansBengali-Bold.ttf"],
  [/[฀-๿]/u, "NotoSansThai-Bold.ttf"],
];
/** Font files a piece of text needs beyond the Latin base fonts. */
export function scriptFonts(text: string): string[] {
  return SCRIPT_FONTS.filter(([pattern]) => pattern.test(text)).map(([, file]) => file);
}

export type OgText = {
  /** Localized headline. */
  title: string;
  /** Localized button label. */
  cta: string;
  /** Text language (BCP 47), for shaping and line breaking. */
  lang: string;
} & ({ variant?: "gift"; eyebrow: string } | { variant: "site" | "blessing" });

/** Fonts needed for an OgText: the base fonts plus any script the text uses. */
export const fontsForText = (value: OgText) => [...OG_BASE_FONTS, ...scriptFonts(
  [value.title, value.cta, "eyebrow" in value ? value.eyebrow : ""].join(" "),
)];

const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/u;
const DISPLAY = "Fraunces, 'Nunito Sans', 'Noto Sans', 'Noto Sans SC', 'Noto Sans KR', 'Noto Sans Arabic', 'Noto Sans Hebrew', 'Noto Sans Devanagari', 'Noto Sans Bengali', 'Noto Sans Thai'";
const BODY = "'Nunito Sans', 'Noto Sans', 'Noto Sans SC', 'Noto Sans KR', 'Noto Sans Arabic', 'Noto Sans Hebrew', 'Noto Sans Devanagari', 'Noto Sans Bengali', 'Noto Sans Thai'";

const text = (value: string, style: Node["style"], lang: string): Node => ({ type: "text", text: value, lang, dir: RTL.test(value) ? "rtl" : "ltr", style });
const PHONE = "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#fff"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`);

const COLUMN_WIDTH = 676;
const columnWidth = (value: OgText) => value.variant === "blessing" ? 628 : COLUMN_WIDTH;
const HEADLINE_SIZE = 96;
const HEADLINE_MAX_HEIGHT = 316;
const headline = (value: OgText, fontSize: number) => text(value.title, {
  fontFamily: DISPLAY, fontSize, fontWeight: 700, color: "#fff8ea", lineHeight: 1.09,
  width: columnWidth(value), flexShrink: 0, textWrap: "balance",
  overflowWrap: fontSize > 72 ? "normal" : "anywhere",
}, value.lang);

export async function fitOgNode(renderer: Pick<Renderer, "measure">, value: OgText): Promise<Node> {
  // Measure the full wrapped title. Capping the node's height alone can paint the last line over the CTA.
  for (let size = HEADLINE_SIZE; size > 48; size -= 4) {
    const { height, runs } = await renderer.measure(headline(value, size));
    const fitsWidth = runs.every(run => run.x >= -1 && run.x + run.width <= columnWidth(value) + 1);
    if (height <= HEADLINE_MAX_HEIGHT && fitsWidth) return ogNode(value, size);
  }
  return ogNode(value, 48);
}

/**
 * The node tree for one image. The title wraps within the text column; text
 * values are data, never markup, so names need no escaping here.
 */
export function ogNode(value: OgText, fontSize = HEADLINE_SIZE): Node {
  const { lang } = value;
  const blessing = value.variant === "blessing";
  const site = value.variant === "site" || blessing;
  const column: Node[] = site ? [
    {
      type: "container",
      style: { display: "flex", alignItems: "center", alignSelf: "flex-start", flexShrink: 0, height: 90, marginTop: 32, padding: "0 32px", borderRadius: 45, backgroundColor: "#ffe19a" },
      children: [text(value.cta, { fontFamily: BODY, fontSize: 43, fontWeight: 800, color: "#163c2e", whiteSpace: "nowrap", textFit: "shrink", maxWidth: columnWidth(value) - 64 }, lang)],
    },
  ] : [
    {
      type: "container", style: { display: "flex", alignItems: "center", gap: 16, alignSelf: "flex-start", flexShrink: 0, marginTop: 34, height: 110, padding: "0 36px 0 12px", borderRadius: 55, backgroundColor: "#ffe19a", boxShadow: "0 6px 0 rgba(8,30,22,0.45)", maxWidth: COLUMN_WIDTH },
      children: [
        { type: "container", style: { display: "flex", alignItems: "center", justifyContent: "center", width: 78, height: 78, borderRadius: 40, backgroundColor: "#184a38" }, children: [{ type: "image", src: PHONE, width: 38, height: 38 }] },
        text(value.cta, { fontFamily: BODY, fontSize: 53, fontWeight: 800, color: "#163c2e", whiteSpace: "nowrap", textFit: "shrink", maxWidth: COLUMN_WIDTH - 142 }, lang),
      ],
    },
  ];
  return {
    type: "container", lang,
    style: { display: "flex", position: "relative", width: OG_WIDTH, height: OG_HEIGHT, backgroundColor: "#123d2f" },
    children: [
      { type: "image", src: OG_ART, width: OG_WIDTH, height: OG_HEIGHT, style: { position: "absolute", left: 0, top: 0 } },
      { type: "container", style: { position: "absolute", left: 64, top: 45, display: "flex", flexDirection: "column", justifyContent: "center", width: columnWidth(value), height: blessing ? 540 : 446 }, children: [headline(value, fontSize), ...column] },
    ],
  };
}
