import { clients, entries, getDb, member, projectMembers, projects, user } from "@track/db";
import { and, eq, inArray } from "drizzle-orm";
import { type Actor, assertCan } from "./actor";
import { TrackError } from "./errors";
import { getProject } from "./projects";
import { orgWide } from "./scope";
import { syncRole, updateRow, updateWhere } from "./store";

export type ProjectRole = "lead" | "member";

/**
 * Makes a server send somebody rows again that their pull cursor is already past: it touches the projects, their
 * clients and the person's entries on them (an edit that changes nothing but the row's number). Without this a person
 * assigned to an existing project would never receive it. A client never needs it, so it does nothing there.
 */
export function redeliver(userId: string, projectIds: string[] | "all", db = getDb()) {
  if (syncRole().kind !== "server") return;
  db.transaction((tx) => {
    const rows = tx
      .select({ id: projects.id, clientId: projects.clientId })
      .from(projects)
      .where(projectIds === "all" ? undefined : inArray(projects.id, projectIds))
      .all();
    const clientIds = new Set(rows.map((r) => r.clientId).filter((id): id is string => id !== null));
    for (const id of clientIds) updateRow(clients, id, {}, tx);
    for (const { id } of rows) {
      updateRow(projects, id, {}, tx);
      updateWhere(entries, and(eq(entries.projectId, id), eq(entries.userId, userId)) as never, {}, tx);
    }
  });
}

/** Puts a member on a project (as its lead or an ordinary member), or changes their role there. Server data. */
export function assignProject(projectId: string, userId: string, role: ProjectRole = "member", actor?: Actor) {
  const who = assertCan(actor, "project:assign", { projectId });
  if (!getProject(projectId, orgWide(who)) || !getProject(projectId, who))
    throw new TrackError("That project doesn't exist.");
  const person = getDb()
    .select()
    .from(member)
    .where(
      and(
        eq(member.userId, userId),
        who.orgId && who.userId !== null ? eq(member.organizationId, who.orgId) : undefined,
      ),
    )
    .get();
  if (!person) throw new TrackError("That person isn't a member.");
  getDb()
    .insert(projectMembers)
    .values({ projectId, userId, role })
    .onConflictDoUpdate({ target: [projectMembers.projectId, projectMembers.userId], set: { role } })
    .run();
  redeliver(userId, [projectId]);
}

/** Takes a member off a project. Their entries stay; their devices stop receiving the project. */
export function unassignProject(projectId: string, userId: string, actor?: Actor) {
  const who = assertCan(actor, "project:assign", { projectId });
  if (!getProject(projectId, who)) throw new TrackError("That project doesn't exist.");
  getDb()
    .delete(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
    .run();
}

/** Display names of accounts (their name, else email), for showing whose entry something is. */
export function userNames(ids: string[]): Map<string, string> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  return new Map(
    getDb()
      .select({ id: user.id, name: user.name, email: user.email })
      .from(user)
      .where(inArray(user.id, unique))
      .all()
      .map((u) => [u.id, u.name || u.email]),
  );
}

/** Who works on a project, with their role there. */
export function projectTeam(projectId: string, actor?: Actor): { userId: string; role: ProjectRole }[] {
  if (actor && !getProject(projectId, actor)) return [];
  return getDb()
    .select({ userId: projectMembers.userId, role: projectMembers.role })
    .from(projectMembers)
    .where(eq(projectMembers.projectId, projectId))
    .all();
}
