import { clearOffline, markAuthFailed, SyncBusyError, type SyncSummary, syncNow, TrackError } from "@track/core";
import { TransportError } from "@track/sync";
import { type ServerLink, transportFor } from "./server-link";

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

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What a sync did, in words, one line each; empty when there was nothing to say. */
export function describeSummary(s: SyncSummary): string[] {
  const lines: string[] = [];
  const uploaded = s.catalog.clients + s.catalog.projects;
  if (uploaded)
    lines.push(
      `↑ ${[
        s.catalog.clients && plural(s.catalog.clients, "client"),
        s.catalog.projects && plural(s.catalog.projects, "project"),
      ]
        .filter(Boolean)
        .join(" and ")}${s.catalog.matched ? ` (${s.catalog.matched} matched to ones the server already had)` : ""}`,
    );
  if (s.catalog.rejected)
    lines.push(
      `! ${plural(s.catalog.rejected, "client or project", "clients or projects")} refused by the server: your role may not create or change them`,
    );
  const pushed = s.pushed.accepted + s.pushed.rewritten;
  if (pushed) lines.push(`↑ ${plural(pushed, "entry", "entries")}`);
  if (s.pulled.applied) lines.push(`↓ ${plural(s.pulled.applied, "change")}`);
  if (s.blocked)
    lines.push(`! ${plural(s.blocked, "entry", "entries")} held back: the project isn't on the server yet`);
  for (const r of s.pushed.rejected)
    lines.push(`! an entry was rejected by the server (${r.reason}): ${r.id.slice(0, 8)}`);
  if (s.pushed.keptDirty)
    lines.push(`${plural(s.pushed.keptDirty, "entry", "entries")} changed while syncing, sent next time`);
  lines.push(...s.notes.map((n) => `! ${n}`));
  return lines;
}

/** "just now", "5m ago", "3h ago", "2d ago". */
export function ago(iso: string | null, now = new Date()): string {
  if (!iso) return "never";
  const minutes = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 60 / 24)}d ago`;
}
