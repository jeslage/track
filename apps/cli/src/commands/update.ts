import { basename } from "node:path";
import { defineCommand } from "citty";
import pc from "picocolors";
import pkg from "../../package.json";
import { assetName, compareVersions, installRelease, latestTag } from "../lib/release";
import { fail } from "../lib/ui";

export default defineCommand({
  meta: { name: "update", description: "Update track to the latest release (or --version X.Y.Z)" },
  args: {
    check: { type: "boolean", description: "Only say whether a newer release exists" },
    version: { type: "string", description: "Install this release (also an older one) instead of the latest" },
    json: { type: "boolean", description: "Machine-readable output (with --check)" },
  },
  async run({ args }) {
    let tag: string;
    let asset: string;
    try {
      asset = assetName();
      tag = args.version ? `v${args.version.replace(/^v/, "")}` : await latestTag();
      compareVersions(tag, pkg.version); // a malformed version stops here
    } catch (e) {
      return fail((e as Error).message);
    }
    const newer = compareVersions(tag, pkg.version) > 0;
    if (args.check) {
      if (args.json)
        console.log(JSON.stringify({ current: pkg.version, latest: tag.slice(1), updateAvailable: newer }));
      else if (newer) console.log(`Update available: ${pkg.version} → ${tag.slice(1)}. Run: track update`);
      else console.log(`track ${pkg.version} is up to date.`);
      return;
    }
    if (!args.version && !newer) return void console.log(`track ${pkg.version} is up to date.`);
    // Run from source (`bun run dev`), `track` isn't a file that can be replaced.
    if (/^bun(\.exe)?$/.test(basename(process.execPath)))
      return fail("This track runs from source: update it with git pull.");
    try {
      await installRelease({ tag, asset, target: process.execPath });
    } catch (e) {
      return fail(`Update failed, track is unchanged: ${(e as Error).message}`);
    }
    console.log(`${pc.green("✓")} track ${pkg.version} → ${tag.slice(1)}`);
  },
});
