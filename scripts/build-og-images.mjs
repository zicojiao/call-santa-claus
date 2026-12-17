// Generic 1200×630 share images, one per website language (public/brand/og/<locale>.jpg), from the
// same template and fonts as the personal gift images. They promote sending a call as a gift and are
// the fallback when a personal image cannot be rendered. Run after changing the copy or art:
//   node scripts/build-og-images.mjs
import init, { Renderer } from "@takumi-rs/wasm";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { fitOgNode, fontsForText, OG_ART, OG_WIDTH, OG_HEIGHT } from "../src/server/og-image.ts";
import { supportedLocales } from "../src/lib/ui-locales.ts";

const root = new URL("../", import.meta.url).pathname;
await init({ module_or_path: await readFile(`${root}node_modules/@takumi-rs/wasm/pkg/takumi_wasm_bg.wasm`) });
const art = await readFile(`${root}public/og/art.jpg`);
await mkdir(`${root}public/brand/og`, { recursive: true });
for (const locale of supportedLocales) {
  const dict = JSON.parse(await readFile(`${root}src/locales/${locale}.json`, "utf8"));
  const { shareImageTitle, shareImageCta } = dict.seo.home;
  const text = { title: shareImageTitle, cta: shareImageCta, lang: locale, variant: "site" };
  const renderer = new Renderer();
  for (const font of fontsForText(text)) await renderer.registerFont(await readFile(`${root}public/og/fonts/${font}`));
  const jpeg = await renderer.render(await fitOgNode(renderer, text), { width: OG_WIDTH, height: OG_HEIGHT, format: "jpeg", quality: 84, images: [{ src: OG_ART, data: art }] });
  await writeFile(`${root}public/brand/og/${locale.toLowerCase()}.jpg`, jpeg);
  console.log(`public/brand/og/${locale.toLowerCase()}.jpg`, Math.round(jpeg.length / 1024), "KB");
  if (locale === "en") {
    // Keep older direct image URLs available with the current English artwork.
    await writeFile(`${root}public/brand/og-image.jpg`, jpeg);
    await sharp(jpeg).extract({ left: 0, top: 15, width: OG_WIDTH, height: 600 })
      .jpeg({ quality: 88 }).toFile(`${root}public/brand/twitter-image.jpg`);
  }
}
