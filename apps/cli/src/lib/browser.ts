/**
 * Opens a page in the default browser, best effort. Returns whether one was started (not whether it worked): the
 * caller always shows the address too. Not in CI, and `TRACK_NO_BROWSER=1` turns it off.
 */
export function openBrowser(url: string): boolean {
  if (process.env.TRACK_NO_BROWSER === "1" || process.env.CI) return false;
  const command =
    process.platform === "darwin"
      ? ["open", url]
      : process.platform === "win32"
        ? ["cmd", "/c", "start", "", url]
        : ["xdg-open", url];
  try {
    Bun.spawn(command, { stdin: "ignore", stdout: "ignore", stderr: "ignore" }).unref();
    return true;
  } catch {
    return false;
  }
}
