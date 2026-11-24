// Builds dist/track. With --install it also replaces ~/.local/bin/track
// (via rename, so a running track isn't overwritten in place).
import { copyFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { $ } from "bun";

const root = join(import.meta.dir, "..");
const out = join(root, "dist", "track");
await $`bun build ${join(root, "src/index.ts")} --compile --outfile ${out}`.quiet();
console.log(`Built ${out}`);

if (process.argv.includes("--install")) {
  const target = join(process.env.HOME!, ".local", "bin", "track");
  copyFileSync(out, `${target}.new`);
  renameSync(`${target}.new`, target);
  console.log(`Installed ${target}`);
}
