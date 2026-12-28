// macOS: builds the menu bar app as the helper that electron-builder packs into Track.app (see electron-builder.yml,
// mac.extraFiles). Nothing to do on other systems; without `swift` the app is simply built without the helper.
import { existsSync } from "node:fs";

if (process.platform !== "darwin") process.exit(0);
const result = Bun.spawnSync(["bun", "run", "--cwd", "../menubar", "build:helper"], {
  stdout: "inherit",
  stderr: "inherit",
});
if (result.exitCode !== 0) process.exit(result.exitCode ?? 1);
if (!existsSync("../menubar/dist/Track Menu.app")) {
  console.warn(
    "swift is not available: the app is built without the menu bar helper (the dashboard keeps its own tray).",
  );
}
