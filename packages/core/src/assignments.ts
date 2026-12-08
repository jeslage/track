import { clientMembers, clients, entries, getDb, member, projectMembers, projects, user } from "@track/db";
import { and, eq, inArray, type SQL } from "drizzle-orm";
import { type Actor, assertCan } from "./actor";
import { listClients } from "./clients";
import { TrackError } from "./errors";
import { getProject } from "./projects";
import { isRole, reachesEverything } from "./roles";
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
  if (!person) throw new TrackError("That person isn't a member.", { code: "member.notMember" });
}

/**
 * Puts a member to work for a client (all its projects, now and later), or changes their role there. Leading a client
 * lets them create projects under it. Whoever may assign only because they lead the client can add members, not
 * leads: making a lead is for the organization-wide right (owner, admin). Server data.
 */
export function assignClient(clientId: string, userId: string, role: ClientRole = "member", actor?: Actor) {
  const who = assertCan(actor, "project:assign", { clientId });
  if (!listClients(who).some((c) => c.id === clientId))
    throw new TrackError("That client doesn't exist.", { code: "client.notFound" });
  if (role === "lead" && !who.permissions.has("project:assign"))
    throw new TrackError("Only an owner or admin can make someone lead of a client.", {
      code: "assignment.clientLeadAdminOnly",
    });
  assertMemberOf(userId, who);
  getDb().transaction((tx) => {
    const before = tx
      .select({ role: clientMembers.role })
      .from(clientMembers)
      .where(and(eq(clientMembers.clientId, clientId), eq(clientMembers.userId, userId)))
      .get();
    if (before?.role === "lead" && role !== "lead" && !who.permissions.has("project:assign"))
      throw new TrackError("Only an owner or admin can change a client's lead.", {
        code: "assignment.clientLeadChangeAdminOnly",
      });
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
  if (!listClients(who).some((c) => c.id === clientId))
    throw new TrackError("That client doesn't exist.", { code: "client.notFound" });
  const target = getDb()
    .select({ role: clientMembers.role })
    .from(clientMembers)
    .where(and(eq(clientMembers.clientId, clientId), eq(clientMembers.userId, userId)))
    .get();
  if (target?.role === "lead" && !who.permissions.has("project:assign"))
    throw new TrackError("Only an owner or admin can remove a client's lead.", {
      code: "assignment.clientLeadRemoveAdminOnly",
    });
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

const projectRoleOf = (projectId: string, userId: string) =>
  getDb()
    .select({ role: projectMembers.role })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
    .get()?.role;

/**
 * Puts a member on a project (as its lead or an ordinary member), or changes their role there. Whoever may assign only
 * by leading (the project, or its client) adds members; making, changing or removing a lead is for the
 * organization-wide right (owner, admin), as for clients. Server data.
 */
export function assignProject(projectId: string, userId: string, role: ProjectRole = "member", actor?: Actor) {
  const who = assertCan(actor, "project:assign", { projectId });
  if ((role === "lead" || projectRoleOf(projectId, userId) === "lead") && !who.permissions.has("project:assign"))
    throw new TrackError("Only an owner or admin can make or change a project's lead.", {
      code: "assignment.projectLeadAdminOnly",
    });
  const project = getProject(projectId, orgWide(who));
  if (!project || project.deletedAt || !getProject(projectId, who))
    throw new TrackError("That project doesn't exist.", { code: "project.notFound" });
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
  if (!person) throw new TrackError("That person isn't a member.", { code: "member.notMember" });
  getDb().transaction((tx) => {
    const before = tx
      .select({ role: projectMembers.role })
      .from(projectMembers)
      .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
      .get();
    // No second row for what the person's client already covers (same rule as `setAssignments`): it would outlive
    // their client role and keep them on the project after they left the client.
    if (!before && project.clientId) {
      const viaClient = tx
        .select({ role: clientMembers.role })
        .from(clientMembers)
        .where(and(eq(clientMembers.clientId, project.clientId), eq(clientMembers.userId, userId)))
        .get();
      if (viaClient)
        throw new TrackError("That project is already covered by the person's client.", {
          code: "assignment.coveredByClient",
        });
    }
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
  if (!getProject(projectId, who)) throw new TrackError("That project doesn't exist.", { code: "project.notFound" });
  if (projectRoleOf(projectId, userId) === "lead" && !who.permissions.has("project:assign"))
    throw new TrackError("Only an owner or admin can remove a project's lead.", {
      code: "assignment.projectLeadRemoveAdminOnly",
    });
  getDb()
    .delete(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
    .run();
}

export type RoleChange = ClientRole | null;
/** What to change for one person: a role, or `null` to take them off. Only the rows that change. */
export type AssignmentChange = {
  clients?: Record<string, RoleChange>;
  projects?: Record<string, RoleChange>;
};

/** A person's direct assignments (not what they reach through a client). For the one who assigns everywhere. */
export function assignmentsOf(
  userId: string,
  actor?: Actor,
): { clients: { clientId: string; role: ClientRole }[]; projects: { projectId: string; role: ProjectRole }[] } {
  assertCan(actor, "project:assign");
  const db = getDb();
  return {
    clients: db
      .select({ clientId: clientMembers.clientId, role: clientMembers.role })
      .from(clientMembers)
      .where(eq(clientMembers.userId, userId))
      .all(),
    projects: db
      .select({ projectId: projectMembers.projectId, role: projectMembers.role })
      .from(projectMembers)
      .where(eq(projectMembers.userId, userId))
      .all(),
  };
}

/**
 * Applies many client and project assignments for one person in one transaction: everything or nothing. It is the
 * owner's tool, so it needs the organization-wide `project:assign` (a client's lead has the Team card instead). A new
 * row is sent to the person's devices (`redeliver`, once for all of them); removing keeps their entries. Owners and
 * admins reach everything and can't be assigned. A project under a client the person works for needs no row of its own.
 */
export function setAssignments(
  userId: string,
  change: AssignmentChange,
  actor?: Actor,
): { added: number; changed: number; removed: number } {
  const who = assertCan(actor, "project:assign");
  const db = getDb();
  const person = db
    .select()
    .from(member)
    .where(
      and(
        eq(member.userId, userId),
        who.orgId && who.userId !== null ? eq(member.organizationId, who.orgId) : undefined,
      ),
    )
    .get();
  if (!person) throw new TrackError("That person isn't a member.", { code: "member.notMember" });
  if (isRole(person.role) && reachesEverything(person.role))
    throw new TrackError("Owners and admins reach everything, so there is nothing to assign.", {
      code: "assignment.reachesEverything",
    });

  const clientChanges = Object.entries(change.clients ?? {});
  const projectChanges = Object.entries(change.projects ?? {});
  const visibleClients = new Set(listClients(who).map((c) => c.id));
  for (const [id] of clientChanges)
    if (!visibleClients.has(id)) throw new TrackError("That client doesn't exist.", { code: "client.notFound" });
  const projectRows = new Map<string, { clientId: string | null }>();
  for (const [id] of projectChanges) {
    const p = getProject(id, who);
    if (!p || p.deletedAt) throw new TrackError("That project doesn't exist.", { code: "project.notFound" });
    projectRows.set(id, { clientId: p.clientId });
  }

  return db.transaction((tx) => {
    const done = { added: 0, changed: 0, removed: 0 };
    const addedClients: string[] = [];
    const addedProjects: string[] = [];
    for (const [clientId, role] of clientChanges) {
      const before = tx
        .select({ role: clientMembers.role })
        .from(clientMembers)
        .where(and(eq(clientMembers.clientId, clientId), eq(clientMembers.userId, userId)))
        .get();
      if (role === null) {
        if (!before) continue;
        tx.delete(clientMembers)
          .where(and(eq(clientMembers.clientId, clientId), eq(clientMembers.userId, userId)))
          .run();
        done.removed++;
      } else if (!before) {
        tx.insert(clientMembers).values({ clientId, userId, role }).run();
        addedClients.push(clientId);
        done.added++;
      } else if (before.role !== role) {
        tx.update(clientMembers)
          .set({ role })
          .where(and(eq(clientMembers.clientId, clientId), eq(clientMembers.userId, userId)))
          .run();
        done.changed++;
      }
    }
    const works = new Set(
      tx
        .select({ id: clientMembers.clientId })
        .from(clientMembers)
        .where(eq(clientMembers.userId, userId))
        .all()
        .map((r) => r.id),
    );
    for (const [projectId, role] of projectChanges) {
      const before = tx
        .select({ role: projectMembers.role })
        .from(projectMembers)
        .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
        .get();
      if (role === null) {
        if (!before) continue;
        tx.delete(projectMembers)
          .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
          .run();
        done.removed++;
        continue;
      }
      const clientId = projectRows.get(projectId)?.clientId;
      if (!before && clientId && works.has(clientId))
        throw new TrackError("That project is already covered by the person's client.", {
          code: "assignment.coveredByClient",
        });
      if (!before) {
        tx.insert(projectMembers).values({ projectId, userId, role }).run();
        addedProjects.push(projectId);
        done.added++;
      } else if (before.role !== role) {
        tx.update(projectMembers)
          .set({ role })
          .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
          .run();
        done.changed++;
      }
    }
    // The cursor is already past all of these: send the new ones again, once, even clients with no projects yet.
    if (syncRole().kind === "server") {
      if (addedClients.length) renumber(clients, inArray(clients.id, addedClients), tx);
      const viaClients = addedClients.length
        ? tx.select({ id: projects.id }).from(projects).where(inArray(projects.clientId, addedClients)).all()
        : [];
      const ids = [...new Set([...addedProjects, ...viaClients.map((p) => p.id)])];
      if (ids.length) redeliver(userId, ids, tx);
    }
    return done;
  });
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
