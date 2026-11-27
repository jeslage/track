import {
  clearOffline,
  markAuthFailed,
  markOffline,
  offlineUntil,
  pendingCount,
  SyncBusyError,
  syncMode,
  syncNow,
  syncState,
  TrackError,
} from "@track/core";
import { TransportError } from "@track/sync";
import { isWrite } from "./autosync";
import { readLink, transportFor } from "./server-link";

/**
 * Online mode: while logged in, a command first brings the local copy up to date and, if it changed something,
 * sends it before returning. Then a timer started in the dashboard is there for `track stop`, and one started here is
 * on the server (and in the dashboard) when the command ends. If the server can't be reached the command simply works
 * on the local copy and the change goes out with a later sync, so offline still works.
 */

/** Commands that read or change time data. Everything else (login, sync, config, …) manages the link itself. */
const DATA_COMMANDS = new Set(["start", "stop", "status", "switch", "add", "rm", "edit", "project", "client", "log"]);

/** A read within this long of the last sync doesn't ask again (a shell prompt calls `status --short` constantly). */
const freshMs = () => (process.env.TRACK_SYNC_FRESH_MS === undefined ? 5_000 : Number(process.env.TRACK_SYNC_FRESH_MS));
/** After an unreachable server, commands stay local for this long. */
const OFFLINE_COOLDOWN_MS = 30_000;
const BEFORE_TIMEOUT_MS = 1_500;
const AFTER_TIMEOUT_MS = 4_000;

const isData = (argv: string[]) => {
  if (argv.some((a) => a === "--help" || a === "-h" || a === "--version")) return false;
  const [command] = argv.filter((a) => !a.startsWith("-"));
  return command === undefined || DATA_COMMANDS.has(command); // `track` alone is `status`
};

/** Whether this command line should sync as it goes. */
export function isOnline(argv: string[]): boolean {
  if (process.env.TRACK_AUTO_SYNC === "0" || syncMode() !== "online" || !isData(argv)) return false;
  return !!readLink() && !syncState().authFailed;
}

const quiet = (argv: string[]) => argv.includes("--json") || argv.includes("--short") || argv.includes("--quiet");

async function attempt(argv: string[], timeoutMs: number) {
  const link = readLink();
  if (!link) return;
  const until = offlineUntil();
  if (until && until.getTime() > Date.now()) return;
  try {
    await syncNow({ transport: transportFor(link, timeoutMs) });
    clearOffline();
  } catch (e) {
    if (e instanceof SyncBusyError) return; // another sync is on it
    if (e instanceof TransportError && (e.code === "network" || e.code === "timeout")) {
      markOffline(new Date(Date.now() + OFFLINE_COOLDOWN_MS));
      if (!quiet(argv)) process.stderr.write("track: server not reachable, working offline (it syncs later)\n");
      return;
    }
    if (e instanceof TransportError && e.code === "unauthorized") {
      markAuthFailed();
      if (!quiet(argv))
        process.stderr.write("track: the server doesn't accept this login any more. Run `track login`.\n");
      return;
    }
    // Anything else (a refused upload, a version mismatch) is for `track sync` to explain: the command still runs.
    if (!quiet(argv) && e instanceof TrackError) process.stderr.write(`track: couldn't sync: ${e.message}\n`);
  }
}

/** Before a command: pull what changed elsewhere (and push anything waiting). Reads skip it when just synced. */
export async function syncBefore(argv: string[]) {
  if (!isOnline(argv)) return;
  if (!isWrite(argv)) {
    const last = syncState().lastSyncedAt;
    if (last && Date.now() - Date.parse(last) < freshMs() && pendingCount() === 0) return;
  }
  await attempt(argv, BEFORE_TIMEOUT_MS);
}

/** After a command that changed something: send it now, and wait for the answer. Returns whether it handled it. */
export async function syncAfter(argv: string[]): Promise<boolean> {
  if (!isOnline(argv)) return false;
  if (isWrite(argv)) await attempt(argv, AFTER_TIMEOUT_MS);
  return true;
}
