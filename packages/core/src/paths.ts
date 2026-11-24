/** /Users/me/foo → ~/foo (paths outside HOME are unchanged). */
export function toTilde(path: string): string {
  const home = process.env.HOME ?? "";
  return home && path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}
