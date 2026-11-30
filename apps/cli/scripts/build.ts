// Builds dist/track. With --install it also replaces ~/.local/bin/track
// (via rename, so a running track isn't overwritten in place).
// With --release it builds every release file instead (dist/release/track-<os>-<arch> and SHA256SUMS): Bun
// cross-compiles, so one machine makes them all. The version in them is the one in package.json.
import { copyFileSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { $ } from "bun";

const root = join(import.meta.dir, "..");
const entry = join(root, "src/index.ts");

if (process.argv.includes("--release")) {
  const dir = join(root, "dist", "release");
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const sums: string[] = [];
  for (const target of ["darwin-arm64", "darwin-x64", "linux-x64", "linux-arm64"]) {
    const out = join(dir, `track-${target}`);
    await $`bun build ${entry} --compile --target=bun-${target} --outfile ${out}`.quiet();
    const hash = new Bun.CryptoHasher("sha256").update(await Bun.file(out).arrayBuffer()).digest("hex");
    sums.push(`${hash}  track-${target}`);
    console.log(`Built ${out}`);
  }
  writeFileSync(join(dir, "SHA256SUMS"), `${sums.join("\n")}\n`);
  process.exit(0);
}

const out = join(root, "dist", "track");
await $`bun build ${entry} --compile --outfile ${out}`.quiet();
console.log(`Built ${out}`);

if (process.argv.includes("--install")) {
  const target = join(process.env.HOME!, ".local", "bin", "track");
  copyFileSync(out, `${target}.new`);
  renameSync(`${target}.new`, target);
  console.log(`Installed ${target}`);
}
