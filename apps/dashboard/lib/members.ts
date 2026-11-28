import "server-only";
import "./db";
import { listInvitations, listMembers, pendingInvitation } from "@track/auth";
import { type Actor, assignmentsOf, can, clientTeam, getProject, projectTeam, type Role } from "@track/core";
import { getClientTree } from "./data";

export type MemberView = {
  userId: string;
  name: string;
  email: string;
  role: Role;
  you: boolean;
  /** Direct assignments, for the list's summary; null for those who reach everything (owner, admin). */
  assigned: { clients: number; projects: number } | null;
};
export type InvitationView = { id: string; email: string; role: Role; expiresAt: string };

/** The people of the organization and the open invitations: for those who may invite (admins and the owner). */
export function getMembersView(actor: Actor): { members: MemberView[]; invitations: InvitationView[] } | undefined {
  if (!can(actor, "member:invite")) return undefined;
  return {
    members: listMembers().map((m) => {
      const mine =
        m.role === "owner" || m.role === "admin" || !can(actor, "project:assign")
          ? null
          : assignmentsOf(m.userId, actor);
      return {
        userId: m.userId,
        name: m.name,
        email: m.email,
        role: m.role,
        you: m.userId === actor.userId,
        assigned: mine && { clients: mine.clients.length, projects: mine.projects.length },
      };
    }),
    invitations: listInvitations(actor).map((i) => ({
      id: i.id,
      email: i.email,
      role: (i.role ?? "member") as Role,
      expiresAt: i.expiresAt.toISOString(),
    })),
  };
}

export type TeamView = {
  team: { userId: string; name: string; role: "lead" | "member" }[];
  /** Members who aren't on it yet. */
  candidates: { userId: string; name: string }[];
  /** Projects only: people who reach it through its client (read-only here, changed on the client). */
  viaClient?: { userId: string; name: string; role: "lead" | "member" }[];
  /** Whether the viewer may make leads (owners and admins; a lead of the client or project adds members only). */
  canMakeLeads?: boolean;
};

/** Who works on a project, for those who may assign people to it. Undefined for everyone else. */
export function getProjectTeamView(actor: Actor, projectId: string): TeamView | undefined {
  if (!can(actor, "project:assign", { projectId })) return undefined;
  const members = listMembers();
  const names = new Map(members.map((m) => [m.userId, m.name || m.email]));
  const team = projectTeam(projectId, actor).map((t) => ({ ...t, name: names.get(t.userId) ?? "Someone" }));
  const on = new Set(team.map((t) => t.userId));
  const clientId = getProject(projectId, actor)?.clientId;
  const viaClient = clientId ? clientTeam(clientId).map((t) => ({ ...t, name: names.get(t.userId) ?? "Someone" })) : [];
  const viaIds = new Set(viaClient.map((t) => t.userId));
  return {
    team,
    viaClient,
    canMakeLeads: can(actor, "project:assign"),
    // Owners and admins reach every project anyway: assigning them would change nothing.
    candidates: members
      .filter((m) => !on.has(m.userId) && !viaIds.has(m.userId) && m.role !== "owner" && m.role !== "admin")
      .map((m) => ({ userId: m.userId, name: m.name || m.email })),
  };
}

/** The invitation behind a link, as far as the join page may say (never who invited, or anything else). */
export function invitationForLink(id: string): { email: string; role: Role } | undefined {
  const found = pendingInvitation(id);
  return found && { email: found.email, role: (found.role ?? "member") as Role };
}

/** Who works for a client, for those who may assign people to it (its lead, or an owner or admin). */
export function getClientTeamView(actor: Actor, clientId: string): TeamView | undefined {
  if (!can(actor, "project:assign", { clientId })) return undefined;
  const members = listMembers();
  const names = new Map(members.map((m) => [m.userId, m.name || m.email]));
  const team = clientTeam(clientId, actor).map((t) => ({ ...t, name: names.get(t.userId) ?? "Someone" }));
  const on = new Set(team.map((t) => t.userId));
  return {
    team,
    canMakeLeads: can(actor, "project:assign"),
    candidates: members
      .filter((m) => !on.has(m.userId) && m.role !== "owner" && m.role !== "admin")
      .map((m) => ({ userId: m.userId, name: m.name || m.email })),
  };
}

export type AccessProject = { id: string; key: string; name: string; archived: boolean };
export type AccessClient = { id: string | null; name: string; code: string | null; projects: AccessProject[] };
export type MemberAccessView = {
  userId: string;
  name: string;
  email: string;
  role: Role;
  /** Owners and admins reach everything: there is nothing to assign, and no tree. */
  reachesEverything: boolean;
  clients: AccessClient[];
  /** The person's direct roles, by client id and by project id. */
  clientRoles: Record<string, "lead" | "member">;
  projectRoles: Record<string, "lead" | "member">;
};

/** One person's access, with every client and project to assign on: for the organization-wide assigner. */
export function getMemberAccessView(actor: Actor, userId: string): MemberAccessView | undefined {
  if (!can(actor, "project:assign")) return undefined;
  const m = listMembers().find((x) => x.userId === userId);
  if (!m) return undefined;
  const base = { userId: m.userId, name: m.name || m.email, email: m.email, role: m.role };
  if (m.role === "owner" || m.role === "admin")
    return { ...base, reachesEverything: true, clients: [], clientRoles: {}, projectRoles: {} };
  const mine = assignmentsOf(userId, actor);
  return {
    ...base,
    reachesEverything: false,
    clients: getClientTree(actor).map((c) => ({
      id: c.id,
      name: c.name,
      code: c.code,
      projects: c.projects.map((p) => ({ id: p.id, key: p.key, name: p.name, archived: p.archived })),
    })),
    clientRoles: Object.fromEntries(mine.clients.map((r) => [r.clientId, r.role])),
    projectRoles: Object.fromEntries(mine.projects.map((r) => [r.projectId, r.role])),
  };
}
