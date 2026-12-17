import { createHash } from "node:crypto";
import { appendFile, readdir } from "node:fs/promises";

// Vite names client assets by content. Change sw.js when the client build changes.
const assets = (await readdir("dist/client/assets")).sort();
const version = createHash("sha256").update(JSON.stringify(assets)).digest("hex").slice(0, 16);
await appendFile("dist/client/sw.js", `\n// Client build: ${version}\n`);
