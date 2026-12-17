// Builds the art layer of the 1200×630 share images (public/og/art.jpg): night-green sky, snow,
// the winter village along the bottom, Santa in an "incoming call" ring and the logo mark.
// Text is added per gift by src/server/og-image.ts. Run: node scripts/build-og-art.mjs
import sharp from "sharp";
import { mkdir } from "node:fs/promises";

const W = 1200, H = 630;
const out = new URL("../public/og/", import.meta.url);
await mkdir(out, { recursive: true });

// Deterministic snow so rebuilding gives the same file.
let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const flakes = Array.from({ length: 110 }, () => {
  const r = random() < 0.85 ? 1 + random() * 1.8 : 2.5 + random() * 2;
  return `<circle cx="${(random() * W).toFixed(1)}" cy="${(random() * H * 0.82).toFixed(1)}" r="${r.toFixed(2)}" fill="#fff" fill-opacity="${(0.18 + random() * 0.5).toFixed(2)}"/>`;
}).join("");

const cx = 912, cy = 268, r = 150;
const sky = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0d3326"/><stop offset="0.55" stop-color="#123d2f"/><stop offset="1" stop-color="#0a281e"/>
    </linearGradient>
    <radialGradient id="glow" cx="${cx}" cy="${cy}" r="360" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#f7c873" stop-opacity="0.42"/><stop offset="0.5" stop-color="#f7c873" stop-opacity="0.12"/><stop offset="1" stop-color="#f7c873" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#sky)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  ${flakes}
  <circle cx="${cx}" cy="${cy}" r="${r + 78}" fill="none" stroke="#f7d79a" stroke-opacity="0.12" stroke-width="3"/>
  <circle cx="${cx}" cy="${cy}" r="${r + 42}" fill="none" stroke="#f7d79a" stroke-opacity="0.26" stroke-width="4"/>
  <circle cx="${cx}" cy="${cy}" r="${r + 12}" fill="#f4e2bb"/>
  <circle cx="${cx}" cy="${cy}" r="${r + 6}" fill="#b3283b"/>
</svg>`);

const santa = await sharp(new URL("../public/images/santa.png", import.meta.url).pathname)
  .extract({ left: 110, top: 12, width: 860, height: 860 }).resize(r * 2, r * 2)
  .composite([{ input: Buffer.from(`<svg width="${r * 2}" height="${r * 2}"><circle cx="${r}" cy="${r}" r="${r}"/></svg>`), blend: "dest-in" }])
  .png().toBuffer();

// The village sits along the bottom, faded into the sky so text above it stays readable.
const villageWidth = W;
const village = await sharp(new URL("../assets/artwork/winter-village-v2.png", import.meta.url).pathname).resize(villageWidth).png().toBuffer();
const villageMeta = await sharp(village).metadata();
const fade = Buffer.from(`<svg width="${villageWidth}" height="${villageMeta.height}"><defs><linearGradient id="f" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.45" stop-color="#fff" stop-opacity="0.55"/><stop offset="1" stop-color="#fff" stop-opacity="0.9"/></linearGradient></defs>
  <rect width="100%" height="100%" fill="url(#f)"/></svg>`);
const villageFaded = await sharp(village).composite([{ input: fade, blend: "dest-in" }]).png().toBuffer();
// Keep the left text column clear: darken the village under it.
const shade = Buffer.from(`<svg width="${W}" height="${H}"><defs><linearGradient id="s" x1="0" y1="0" x2="1" y2="0">
  <stop offset="0" stop-color="#0b2a20" stop-opacity="0.82"/><stop offset="0.5" stop-color="#0b2a20" stop-opacity="0.55"/><stop offset="0.72" stop-color="#0b2a20" stop-opacity="0"/></linearGradient></defs>
  <rect width="100%" height="100%" fill="url(#s)"/></svg>`);

const logo = await sharp(new URL("../public/brand/logo-source.png", import.meta.url).pathname).resize(48, 48)
  .composite([{ input: Buffer.from(`<svg width="48" height="48"><rect width="48" height="48" rx="12"/></svg>`), blend: "dest-in" }]).png().toBuffer();

await sharp(sky)
  .composite([
    { input: villageFaded, left: 0, top: H - villageMeta.height + 140 },
    { input: shade, left: 0, top: 0 },
    { input: santa, left: cx - r, top: cy - r },
    { input: logo, left: 76, top: 548 },
  ])
  .jpeg({ quality: 84, mozjpeg: true })
  .toFile(new URL("art.jpg", out).pathname);
console.log("public/og/art.jpg");
