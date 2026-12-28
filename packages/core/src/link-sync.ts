import { TransportError } from "@track/sync";
import { TrackError } from "./errors";
import { type ServerLink, transportFor } from "./server-link";
import { clearOffline, markAuthFailed, SyncBusyError, type SyncSummary, syncNow } from "./sync-client";

/** Runs a sync. Failures the user can act on become a `TrackError` that says what to do. */
export async function runSync(link: ServerLink): Promise<SyncSummary> {
  try {
    const summary = await syncNow({ transport: transportFor(link) });
    clearOffline(); // the server answered: online commands may use it again
    return summary;
  } catch (e) {
    // Remembered, so background syncs stop knocking and `status` can say why nothing arrives.
    if (e instanceof TransportError && e.code === "unauthorized") markAuthFailed();
    throw explain(e);
  }
}

export function explain(e: unknown): unknown {
  if (e instanceof SyncBusyError) return e;
  if (e instanceof TransportError)
    return new TrackError(
      e.code === "unauthorized"
        ? "The server doesn't accept this login any more (revoked, expired or a wrong token). Run `track login` again."
        : e.message,
    );
  return e;
}
