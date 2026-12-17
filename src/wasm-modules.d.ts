/** Cloudflare Workers compile `.wasm?module` imports to a WebAssembly.Module (Vite plugin "CompiledWasm"). */
declare module "*.wasm?module" {
  const module: WebAssembly.Module;
  export default module;
}
