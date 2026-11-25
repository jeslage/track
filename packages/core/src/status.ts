import { entries, getDb } from "@track/db";
import { isNull, max } from "drizzle-orm";
import { clientColorHex } from "./colors";
import { durationMs, entriesBetween, isForgotten, runningEntry } from "./entries";
import { listProjects, type ProjectWithClient, projectKey } from "./projects";
import { startOfDay } from "./time";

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
};

export function statusSnapshot(now = new Date()): StatusSnapshot {
  const running = runningEntry();
  const today = startOfDay(now);
  const todayMs = entriesBetween(today, new Date(today.getTime() + 36e5 * 25)).reduce(
    (sum, e) => sum + durationMs(e, now),
    0,
  );
  return {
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
export function projectsByRecency(includeArchived = false): ProjectWithClient[] {
  const lastUsed = new Map(
    getDb()
      .select({ projectId: entries.projectId, last: max(entries.startedAt) })
      .from(entries)
      .where(isNull(entries.deletedAt))
      .groupBy(entries.projectId)
      .all()
      .map((r) => [r.projectId, r.last ?? ""] as const),
  );
  // listProjects is ordered by name and the sort is stable, so ties (never used) stay alphabetical
  return listProjects(includeArchived).sort((a, b) =>
    (lastUsed.get(b.id) ?? "").localeCompare(lastUsed.get(a.id) ?? ""),
  );
}
