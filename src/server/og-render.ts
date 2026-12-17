import init, { Renderer } from "@takumi-rs/wasm";
import takumiWasm from "@takumi-rs/wasm/takumi_wasm_bg.wasm?module";
import { OG_ART, OG_HEIGHT, OG_WIDTH, fitOgNode, fontsForText, type OgText } from "./og-image";

export type OgEnv = { ASSETS: Fetcher };

/**
 * Renders share images in the Worker with Takumi (Rust, WebAssembly). The renderer, the art and
 * each font are loaded once per isolate; script fonts (CJK, Arabic, Devanagari…) only when a
 * gift needs them.
 */
let renderer: Promise<Renderer> | undefined;
let art: Promise<Uint8Array> | undefined;
const fonts = new Map<string, Promise<unknown>>();

/** Static assets by path. The origin only matters to the local dev server, which checks the host. */
async function asset(env: OgEnv, origin: string, path: string) {
  const response = await env.ASSETS.fetch(new Request(new URL(path, origin)));
  if (!response.ok) throw new Error(`asset ${path}: ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

export async function renderOgImage(env: OgEnv, text: OgText, origin: string): Promise<Uint8Array<ArrayBuffer>> {
  renderer ??= init({ module_or_path: takumiWasm }).then(() => new Renderer());
  art ??= asset(env, origin, "/og/art.jpg");
  const instance = await renderer.catch(error => { renderer = undefined; throw error; });
  for (const file of fontsForText(text)) {
    if (!fonts.has(file)) fonts.set(file, asset(env, origin, `/og/fonts/${file}`).then(bytes => instance.registerFont(bytes)).catch(error => { fonts.delete(file); throw error; }));
    await fonts.get(file);
  }
  const image = await art.catch(error => { art = undefined; throw error; });
  return instance.render(await fitOgNode(instance, text), { width: OG_WIDTH, height: OG_HEIGHT, format: "jpeg", quality: 84, images: [{ src: OG_ART, data: image }] });
}
