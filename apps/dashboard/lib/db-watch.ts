import "server-only";
import "./db";
import { getDataVersion } from "@track/db";
import { createWatcher } from "./watcher";

// Next can instantiate this module more than once (per route, HMR), so keep one watcher per process.
const key = Symbol.for("track.dbWatcher");
const g = globalThis as unknown as Record<symbol, ReturnType<typeof createWatcher> | undefined>;

/** Tells open tabs the database changed, for writes this process made itself (a device syncing through the API). */
export function notifyDbChange() {
  g[key]?.notify();
}

/** Calls `cb` whenever another process (e.g. the CLI) commits to the database. Returns an unsubscribe function. */
export function onDbChange(cb: () => void) {
  g[key] ??= createWatcher(getDataVersion);
  return g[key].subscribe(cb);
}
