import { readLink, runSync, SyncBusyError, syncState } from "@track/core";

/**
 * Keeps this computer in step with its server while the app runs: once at start, every minute, and shortly after the
 * person's own changes. Quiet by design: a sync that fails (offline, a revoked login) is remembered by core and shown in
 * Settings, and the next one tries again.
 */
export function startSyncLoop(onSynced: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  const run = async () => {
    if (running) return;
    const link = readLink();
    const state = syncState();
    // Only a database that was connected on purpose (the login asks before uploading what it holds) syncs by itself.
    if (!link || !state.linked || state.authFailed) return;
    running = true;
    try {
      await runSync(link);
      onSynced();
    } catch (e) {
      if (!(e instanceof SyncBusyError)) onSynced(); // a failed sync may still have changed the sync state
    } finally {
      running = false;
    }
  };
  setInterval(run, 60_000).unref();
  void run();
  /** Called after a write: waits a moment so a burst of edits goes up as one. */
  return () => {
    clearTimeout(timer);
    timer = setTimeout(run, 2000);
    timer.unref?.();
  };
}
