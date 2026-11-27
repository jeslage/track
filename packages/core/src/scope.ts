import { entries, projects } from "@track/db";
import { and, eq, inArray, or, type SQL, sql } from "drizzle-orm";
import type { Actor } from "./actor";

/**
 * What a scoped actor (an account on a server) may see. Reads take an optional actor: none, or the local one, means no
 * scoping, so the CLI and the local dashboard behave as before. Mutations always have an actor (`assertCan`).
 * Rows of another organization are never visible; an actor without an organization (a server not yet set up with
 * one) sees rows regardless of it.
 */
export const isScoped = (actor?: Actor): actor is Actor => !!actor && actor.userId !== null;

/** The same actor, allowed to see every project: for rules that must hold across the whole organization (names). */
export const orgWide = (actor: Actor): Actor => ({ ...actor, assigned: "all" });

const inList = (column: typeof projects.id | typeof entries.projectId, ids: Iterable<string>): SQL => {
  const list = [...ids];
  return list.length ? inArray(column, list) : sql`0`;
};

/** Ids of the projects the actor may work on: assigned, or led. "all" when there is no limit. */
export function visibleProjectIds(actor: Actor): Set<string> | "all" {
  return actor.assigned === "all" ? "all" : new Set([...actor.assigned, ...actor.led]);
}

export function projectScope(actor?: Actor): SQL | undefined {
  if (!isScoped(actor)) return undefined;
  const ids = visibleProjectIds(actor);
  return and(
    actor.orgId ? eq(projects.orgId, actor.orgId) : undefined,
    ids === "all" ? undefined : inList(projects.id, ids),
  );
}

/** Entries: with `mine`, only the actor's own (a running timer, today's total); otherwise everything it may read. */
export function entryScope(actor?: Actor, options: { mine?: boolean } = {}): SQL | undefined {
  if (!isScoped(actor)) return undefined;
  const org = actor.orgId ? eq(entries.orgId, actor.orgId) : undefined;
  const own = eq(entries.userId, actor.userId as string);
  if (options.mine) return and(org, own);
  if (actor.permissions.has("entry:read-all")) return org;
  return and(org, actor.led.size ? or(own, inList(entries.projectId, actor.led)) : own);
}

/** Whether an entry is the actor's own (the only ones a person may change). */
export const ownsEntry = (actor: Actor, entry: { userId: string | null; orgId: string | null }): boolean =>
  !isScoped(actor) || (entry.userId === actor.userId && (!actor.orgId || entry.orgId === actor.orgId));
