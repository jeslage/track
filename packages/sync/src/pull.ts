import type { Change } from "./protocol";
import type { SyncActor } from "./push";

/**
 * Whether a pulled row is visible to the actor: the organization's projects they are assigned to ("all": every one),
 * the clients of those, and entries that are their own (everyone's in the organization with `readAll`) on them. A
 * device only ever pulls its own user's entries; the team view is the dashboard's.
 */
export function canSee(
  actor: SyncActor,
  change: Change,
  options: { readAll?: boolean; projects?: ReadonlySet<string> | "all"; clients?: ReadonlySet<string> | "all" } = {},
): boolean {
  if (change.row.orgId !== actor.orgId) return false;
  const [projects, clients] = [options.projects ?? "all", options.clients ?? "all"];
  const among = (ids: ReadonlySet<string> | "all", id: string) => ids === "all" || ids.has(id);
  if (change.table === "client") return among(clients, change.row.id);
  if (change.table === "project") return among(projects, change.row.id);
  if (!among(projects, change.row.projectId)) return false;
  return options.readAll === true || change.row.userId === actor.userId;
}

/**
 * One page of a pull: changes after `since` in `serverSeq` order, at most `limit`. Every write has its own sequence
 * number, so a cursor never splits a group. Rows the server hasn't numbered are never sent.
 */
export function pagePull(changes: Change[], since: number, limit: number) {
  const after = changes
    .filter((c) => c.row.serverSeq !== null && c.row.serverSeq > since)
    .sort((a, b) => (a.row.serverSeq as number) - (b.row.serverSeq as number));
  const page = after.slice(0, limit);
  return {
    changes: page,
    nextSince: page.length ? (page[page.length - 1].row.serverSeq as number) : since,
    hasMore: after.length > limit,
  };
}
