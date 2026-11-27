import { syncState } from "@track/core";
import { readLink } from "./server-link";

/** Commands (and subcommands) that change something worth syncing. */
const WRITES: Record<string, string[] | "all"> = {
  start: "all",
  stop: "all",
  switch: "all",
  add: "all",
  rm: "all",
  edit: "all",
  project: ["add", "edit", "merge", "remove"],
  client: ["add", "edit", "remove"],
};

/** Whether this command line changed data (`track stop`, `track project add`, but not `track log`). */
export function isWrite(argv: string[]): boolean {
  const [command, sub] = argv.filter((a) => !a.startsWith("-"));
  const subs = command ? WRITES[command] : undefined;
  return subs === "all" || (subs !== undefined && sub !== undefined && subs.includes(sub));
}

/**
 * After a command that changed data, sync in a separate, detached process: no waiting, no output, no way to break
 * `--json`. Only when logged in, and not with TRACK_AUTO_SYNC=0. Failures are the next sync's problem.
 */
export function syncInBackground(argv: string[] = process.argv.slice(2)) {
  try {
    if (process.env.TRACK_AUTO_SYNC === "0" || !isWrite(argv) || !readLink()) return;
    if (syncState().authFailed) return; // the server refused this login: no point knocking until `track login`
    // A compiled binary is its own entry point; from source it is `bun <script>`.
    const compiled = Bun.main.startsWith("/$bunfs/");
    const cmd = compiled ? [process.execPath, "sync", "--quiet"] : [process.execPath, Bun.main, "sync", "--quiet"];
    Bun.spawn(cmd, { stdin: "ignore", stdout: "ignore", stderr: "ignore", env: process.env }).unref();
  } catch {}
}
