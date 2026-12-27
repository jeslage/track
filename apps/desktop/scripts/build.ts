// Bundles the main process and the preload script into dist/. Electron's own modules and the native driver stay external;
// the internal packages (TypeScript source) are bundled in.
import { cpSync, mkdirSync } from "node:fs";

mkdirSync("dist", { recursive: true });
const shared = { target: "node" as const, external: ["electron", "better-sqlite3"], outdir: "dist" };
const main = await Bun.build({ ...shared, entrypoints: ["src/main.ts"], format: "esm", naming: "main.js" });
// A sandboxed preload must be CommonJS.
const preload = await Bun.build({ ...shared, entrypoints: ["src/preload.ts"], format: "cjs", naming: "preload.cjs" });
for (const result of [main, preload]) {
  if (!result.success) {
    for (const log of result.logs) console.error(log);
    process.exit(1);
  }
}
cpSync("renderer", "dist/renderer", { recursive: true });
