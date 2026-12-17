import { defineConfig } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { readFileSync, readdirSync } from "node:fs";
import { supportedLocales } from "./src/lib/ui-locales.ts";
import { localizedPath } from "./src/lib/locale-path.ts";
import en from "./src/locales/en.json" with { type: "json" };

export default defineConfig({
  optimizeDeps: { exclude: ['@spatius/avatarkit'] },
  // Keep responsive hero assets separate: phones must not download the desktop image.
  build: { assetsInlineLimit: 0 },
  plugins: [
    {
      name: "spatius-avatar-wasm",
      apply: "build",
      applyToEnvironment: environment => environment.name === "client",
      generateBundle() {
        // AvatarKit selects the scalar or SIMD binary at runtime, relative to its JS.
        const sdkAssets = new URL("./node_modules/@spatius/avatarkit/dist/", import.meta.url);
        for (const name of readdirSync(sdkAssets)) {
          if (/^avatar_core_wasm.*\.wasm$/.test(name)) {
            this.emitFile({ type: "asset", fileName: `assets/${name}`, source: readFileSync(new URL(name, sdkAssets)) });
          }
        }
      },
    },
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    tanstackStart({
      server: { build: { inlineCss: true } },
      prerender: { enabled: true, autoSubfolderIndex: false, autoStaticPathsDiscovery: false, crawlLinks: false, failOnError: true },
      // Every website language of each public page is prerendered at its own URL.
      pages: supportedLocales.flatMap(locale =>
        Object.values(en.seo).filter(page => page.index).map(page => ({
          path: localizedPath(locale, page.path), prerender: { enabled: true },
        }))),
    }),
    react(),
    {
      name: "exclude-local-worker-secrets",
      apply: "build",
      generateBundle: {
        order: "post",
        handler(_options, bundle) {
          // Wrangler uses encrypted bindings on deployment. Keep the local credentials at the project root.
          delete bundle[".dev.vars"];
        },
      },
    },
  ],
});
