import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * On macOS the packaged app carries the menu bar app as a helper (`Track.app/Contents/Library/LoginItems/Track Menu.app`,
 * see electron-builder.yml). When it is there it owns everything that stays resident (icon, popover, shortcut, idle and
 * forgotten-timer prompts) and this process is only the dashboard window: it quits with its last window, and the menu
 * bar app opens it again on demand. `TRACK_MENUBAR=1|0` forces the answer (tests).
 */
export const helperPath = () => join(dirname(process.execPath), "..", "Library", "LoginItems", "Track Menu.app");

export function hasMenubar(env: NodeJS.ProcessEnv = process.env, platform = process.platform): boolean {
  if (env.TRACK_MENUBAR === "1") return true;
  if (env.TRACK_MENUBAR === "0") return false;
  return platform === "darwin" && existsSync(helperPath());
}

/** Makes sure the menu bar app is running (opening an app that already runs does nothing). */
export function startMenubar() {
  const path = helperPath();
  if (!existsSync(path)) return;
  spawn("open", ["-g", "-a", path], { stdio: "ignore", detached: true })
    .on("error", () => {})
    .unref();
}
