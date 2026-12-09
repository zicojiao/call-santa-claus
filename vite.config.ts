import { defineConfig } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { readFileSync, readdirSync } from "node:fs";
export default defineConfig({
  optimizeDeps: { exclude: ["@spatius/avatarkit"] },
  // Keep responsive hero assets separate: phones must not download the desktop image.
  build: { assetsInlineLimit: 0 },
  plugins: [
    {
      name: "spatius-avatar-wasm",
      apply: "build",
      applyToEnvironment: environment => environment.name === "client",
      generateBundle() {
        // AvatarKit loads its scalar or SIMD binary relative to the bundled JavaScript.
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
      pages: ["/", "/how-it-works", "/privacy", "/terms"].map(path => ({path, prerender: {enabled: true}})),
    }),
    react(),
  ],
});
