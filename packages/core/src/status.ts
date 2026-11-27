import { entries, getDb } from "@track/db";
import { and, isNull, max } from "drizzle-orm";
import type { Actor } from "./actor";
import { clientColorHex } from "./colors";
import { durationMs, entriesBetween, isForgotten, runningEntry } from "./entries";
import { listProjects, type ProjectWithClient, projectKey } from "./projects";
import { addDays, dayKey, dayStart, type Zone } from "./pure";
import { entryScope } from "./scope";
import { pendingCount, syncMode, syncState } from "./sync-client";
import { localZone } from "./time";

export type ClientSummary = { name: string; color: string | null };

/** Stable integration shape behind `track status --json`; only ever add fields. */
export type StatusSnapshot = {
  running: {
    key: string;
    project: string;
    description: string | null;
    startedAt: string;
    elapsedMs: number;
    forgotten: boolean;
    client: ClientSummary | null;
  } | null;
  todayMs: number;
  /** Team sync. `pending` counts rows waiting to be pushed, and is 0 while not linked to a server. */
  sync: {
    linked: boolean;
    lastSyncedAt: string | null;
    pending: number;
    authFailed: boolean;
    /** `online` (commands sync as they go) or `local` (background sync only). */
    mode: "online" | "local";
  };
};

/** Your own timer and day: a scoped actor never sees anyone else's here. */
export function statusSnapshot(now = new Date(), actor?: Actor, zone: Zone = localZone()): StatusSnapshot {
  const running = runningEntry(actor);
  const key = dayKey(zone, now);
  const todayMs = entriesBetween(dayStart(zone, key), dayStart(zone, addDays(key, 1)), actor, { mine: true }).reduce(
    (sum, e) => sum + durationMs(e, now),
    0,
  );
  const sync = syncState();
  return {
    sync: {
      linked: sync.linked,
      lastSyncedAt: sync.lastSyncedAt,
      pending: sync.linked ? pendingCount() : 0,
      authFailed: sync.authFailed !== null,
      mode: syncMode(),
    },
    running: running
      ? {
          key: projectKey(running.project),
          project: running.project.name,
          description: running.description,
          startedAt: running.startedAt,
          elapsedMs: durationMs(running, now),
          forgotten: isForgotten(running, now),
          client: clientSummary(running.project),
        }
      : null,
    todayMs,
  };
}

export const clientSummary = (p: ProjectWithClient): ClientSummary | null =>
  p.client && { name: p.client.name, color: clientColorHex(p.client.color) ?? null };

/** Projects, most recently tracked first; never-tracked ones follow alphabetically. */
export function projectsByRecency(includeArchived = false, actor?: Actor): ProjectWithClient[] {
  const lastUsed = new Map(
    getDb()
      .select({ projectId: entries.projectId, last: max(entries.startedAt) })
      .from(entries)
      .where(and(isNull(entries.deletedAt), entryScope(actor)))
      .groupBy(entries.projectId)
      .all()
      .map((r) => [r.projectId, r.last ?? ""] as const),
  );
  // listProjects is ordered by name and the sort is stable, so ties (never used) stay alphabetical
  return listProjects(includeArchived, actor).sort((a, b) =>
    (lastUsed.get(b.id) ?? "").localeCompare(lastUsed.get(a.id) ?? ""),
  );
}
