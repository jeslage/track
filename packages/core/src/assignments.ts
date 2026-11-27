import { clientMembers, clients, entries, getDb, member, projectMembers, projects, user } from "@track/db";
import { and, eq, inArray, type SQL } from "drizzle-orm";
import { type Actor, assertCan } from "./actor";
import { listClients } from "./clients";
import { TrackError } from "./errors";
import { getProject } from "./projects";
import { orgWide } from "./scope";
import { renumber, syncRole } from "./store";

/**
 * Makes a server send somebody rows again that their pull cursor is already past: it renumbers the projects, their
 * clients and the person's entries on them (not an edit: `updated_at` stays, so offline edits still win). A client
 * never needs it, so it does nothing there.
 */
export function redeliver(userId: string, projectIds: string[] | "all", db = getDb()) {
  if (syncRole().kind !== "server") return;
  db.transaction((tx) => {
    const rows = tx
      .select({ id: projects.id, clientId: projects.clientId })
      .from(projects)
      .where(projectIds === "all" ? undefined : inArray(projects.id, projectIds))
      .all();
    const clientIds = [...new Set(rows.map((r) => r.clientId).filter((id): id is string => id !== null))];
    if (clientIds.length) renumber(clients, inArray(clients.id, clientIds), tx);
    if (rows.length) {
      const ids = rows.map((r) => r.id);
      renumber(projects, inArray(projects.id, ids), tx);
      renumber(entries, and(inArray(entries.projectId, ids), eq(entries.userId, userId)) as SQL, tx);
    }
  });
}

export type ProjectRole = "lead" | "member";
export type ClientRole = ProjectRole;

function assertMemberOf(userId: string, who: Actor) {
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
}

/**
 * Puts a member to work for a client (all its projects, now and later), or changes their role there. Leading a client
 * lets them create projects under it. Whoever may assign only because they lead the client can add members, not
 * leads: making a lead is for the organization-wide right (owner, admin). Server data.
 */
export function assignClient(clientId: string, userId: string, role: ClientRole = "member", actor?: Actor) {
  const who = assertCan(actor, "project:assign", { clientId });
  if (!listClients(who).some((c) => c.id === clientId)) throw new TrackError("That client doesn't exist.");
  if (role === "lead" && !who.permissions.has("project:assign"))
    throw new TrackError("Only an owner or admin can make someone lead of a client.");
  assertMemberOf(userId, who);
  getDb().transaction((tx) => {
    const before = tx
      .select({ role: clientMembers.role })
      .from(clientMembers)
      .where(and(eq(clientMembers.clientId, clientId), eq(clientMembers.userId, userId)))
      .get();
    if (before?.role === "lead" && role !== "lead" && !who.permissions.has("project:assign"))
      throw new TrackError("Only an owner or admin can change a client's lead.");
    tx.insert(clientMembers)
      .values({ clientId, userId, role })
      .onConflictDoUpdate({ target: [clientMembers.clientId, clientMembers.userId], set: { role } })
      .run();
    if (!before) {
      // The cursor is already past the client and its projects: send them again, even a client with no projects yet.
      if (syncRole().kind === "server") renumber(clients, eq(clients.id, clientId), tx);
      const ids = tx.select({ id: projects.id }).from(projects).where(eq(projects.clientId, clientId)).all();
      if (ids.length)
        redeliver(
          userId,
          ids.map((p) => p.id),
          tx,
        );
    }
  });
}

/** Takes a member off a client. Their entries stay; their devices stop receiving it (projects they hold directly stay). */
export function unassignClient(clientId: string, userId: string, actor?: Actor) {
  const who = assertCan(actor, "project:assign", { clientId });
  if (!listClients(who).some((c) => c.id === clientId)) throw new TrackError("That client doesn't exist.");
  const target = getDb()
    .select({ role: clientMembers.role })
    .from(clientMembers)
    .where(and(eq(clientMembers.clientId, clientId), eq(clientMembers.userId, userId)))
    .get();
  if (target?.role === "lead" && !who.permissions.has("project:assign"))
    throw new TrackError("Only an owner or admin can remove a client's lead.");
  getDb()
    .delete(clientMembers)
    .where(and(eq(clientMembers.clientId, clientId), eq(clientMembers.userId, userId)))
    .run();
}

/** Who works for a client, with their role there. */
export function clientTeam(clientId: string, actor?: Actor): { userId: string; role: ClientRole }[] {
  if (actor && !listClients(actor).some((c) => c.id === clientId)) return [];
  return getDb()
    .select({ userId: clientMembers.userId, role: clientMembers.role })
    .from(clientMembers)
    .where(eq(clientMembers.clientId, clientId))
    .all();
}

/** Puts a member on a project (as its lead or an ordinary member), or changes their role there. Server data. */
export function assignProject(projectId: string, userId: string, role: ProjectRole = "member", actor?: Actor) {
  const who = assertCan(actor, "project:assign", { projectId });
  const project = getProject(projectId, orgWide(who));
  if (!project || project.deletedAt || !getProject(projectId, who)) throw new TrackError("That project doesn't exist.");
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
  getDb().transaction((tx) => {
    const before = tx
      .select({ role: projectMembers.role })
      .from(projectMembers)
      .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
      .get();
    tx.insert(projectMembers)
      .values({ projectId, userId, role })
      .onConflictDoUpdate({ target: [projectMembers.projectId, projectMembers.userId], set: { role } })
      .run();
    if (!before) redeliver(userId, [projectId], tx); // a role change sends nothing new
  });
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
