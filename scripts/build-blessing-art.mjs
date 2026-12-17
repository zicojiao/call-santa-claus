// Build the keepsake illustration and the localized public share previews.
import init, { Renderer } from "@takumi-rs/wasm";
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { fitOgNode, fontsForText, OG_ART, OG_HEIGHT, OG_WIDTH } from "../src/server/og-image.ts";
import { supportedLocales } from "../src/lib/ui-locales.ts";

const root = new URL("../", import.meta.url);
const asset = path => new URL(path, root);
const room = asset("public/images/santa-call-winter-room.webp");
const santa = await sharp(await readFile(asset("public/images/santa-call-smile.webp"))).trim().png().toBuffer();
const width = 900, height = 460;
const portrait = await sharp(santa).resize({ height: 720 }).png().toBuffer();
const portraitWidth = (await sharp(portrait).metadata()).width;
const cropped = await sharp(portrait).extract({ left: 0, top: 0, width: portraitWidth, height: 435 }).png().toBuffer();
const tint = Buffer.alloc(width * height * 4);
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const offset = (y * width + x) * 4;
    tint[offset] = 38;
    tint[offset + 1] = 19;
    tint[offset + 2] = 19;
    tint[offset + 3] = Math.round(32 + 84 * Math.pow(Math.abs(x - width / 2) / (width / 2), 1.5));
  }
}
const keepsake = await sharp(await readFile(room)).resize(width, height).composite([
  { input: tint, raw: { width, height, channels: 4 } },
  { input: cropped, left: Math.floor((width - portraitWidth) / 2) + 8, top: 25 },
]).webp({ quality: 88 }).toBuffer();
await writeFile(asset("public/images/santa-blessing-scene.webp"), keepsake);

// A cranberry greeting-card panel keeps the headline readable in small previews.
const ogPortrait = await sharp(keepsake).resize(472, OG_HEIGHT, { fit: "cover", position: "attention" }).toBuffer();
const frame = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}"><rect x="16" y="16" width="1168" height="598" rx="8" fill="none" stroke="#edc783" stroke-opacity=".58" stroke-width="2"/></svg>`);
const art = await sharp({ create: { width: OG_WIDTH, height: OG_HEIGHT, channels: 3, background: "#561c29" } })
  .composite([{ input: ogPortrait, left: OG_WIDTH - 472, top: 0 }, { input: frame }]).jpeg({ quality: 88 }).toBuffer();

await init({ module_or_path: await readFile(asset("node_modules/@takumi-rs/wasm/pkg/takumi_wasm_bg.wasm")) });
for (const locale of supportedLocales) {
  const dict = JSON.parse(await readFile(asset(`src/locales/${locale}.json`), "utf8"));
  const { shareTitle: title, shareCta: cta } = dict.gift.blessing;
  const text = { title, cta, lang: locale, variant: "blessing" };
  const renderer = new Renderer();
  for (const font of fontsForText(text)) await renderer.registerFont(await readFile(asset(`public/og/fonts/${font}`)));
  const image = await renderer.render(await fitOgNode(renderer, text), {
    width: OG_WIDTH, height: OG_HEIGHT, format: "jpeg", quality: 86, images: [{ src: OG_ART, data: art }],
  });
  await writeFile(asset(`public/brand/og/blessing-${locale.toLowerCase()}.jpg`), image);
}
