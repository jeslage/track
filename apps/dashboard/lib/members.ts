import "server-only";
import "./db";
import { listInvitations, listMembers, pendingInvitation } from "@track/auth";
import { type Actor, can, clientTeam, getProject, projectTeam, type Role } from "@track/core";

export type MemberView = { userId: string; name: string; email: string; role: Role; you: boolean };
export type InvitationView = { id: string; email: string; role: Role; expiresAt: string };

/** The people of the organization and the open invitations: for those who may invite (admins and the owner). */
export function getMembersView(actor: Actor): { members: MemberView[]; invitations: InvitationView[] } | undefined {
  if (!can(actor, "member:invite")) return undefined;
  return {
    members: listMembers().map((m) => ({
      userId: m.userId,
      name: m.name,
      email: m.email,
      role: m.role,
      you: m.userId === actor.userId,
    })),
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
  /** Clients only: whether the viewer may make leads (owners and admins; a client's own lead adds members only). */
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
