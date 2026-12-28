// The team: members, invitations and who works on which client or project. It needs accounts, so it lives in the server
// (`TeamHost`, implemented in packages/server/src/team.ts on @track/auth) and reaches the methods through the context. A
// context without a `team` (the desktop app, a server without accounts) answers "needs accounts".

import { TrackError } from "@track/core";
import type { Ctx } from "../context";

export type TeamRole = "owner" | "admin" | "member";
export type MemberView = {
  userId: string;
  name: string;
  email: string;
  role: TeamRole;
  you: boolean;
  /** Direct assignments, for the list's summary; null for those who reach everything (owner, admin). */
  assigned: { clients: number; projects: number } | null;
};
export type InvitationView = { id: string; email: string; role: TeamRole; expiresAt: string };
export type MembersView = {
  members: MemberView[];
  invitations: InvitationView[];
  /** Changes roles and removes people (the owner). Admins invite members only. */
  canManage: boolean;
  /** May open a person's page to assign them to clients and projects. */
  canAssign: boolean;
  /** The server can send mail: invitations are mailed, and there is a Resend. */
  mailOn: boolean;
};

/** What happened to the mail of an invitation: not set up, sent, or failed (the invitation itself always stands). */
export type MailOutcome = { status: "off" } | { status: "sent" } | { status: "failed"; error: string };

export type TeamMember = { userId: string; name: string; role: "lead" | "member" };
export type TeamView = {
  team: TeamMember[];
  /** Members who aren't on it yet. */
  candidates: { userId: string; name: string }[];
  /** Projects only: people who reach it through its client (read-only here, changed on the client). */
  viaClient?: TeamMember[];
  /** Whether the viewer may make leads (owners and admins; a lead adds members only). */
  canMakeLeads?: boolean;
};

export type AccessProject = { id: string; key: string; name: string; archived: boolean };
export type AccessClient = { id: string | null; name: string; code: string | null; projects: AccessProject[] };
export type MemberAccessView = {
  userId: string;
  name: string;
  email: string;
  role: TeamRole;
  /** Owners and admins reach everything: there is nothing to assign, and no tree. */
  reachesEverything: boolean;
  clients: AccessClient[];
  clientRoles: Record<string, "lead" | "member">;
  projectRoles: Record<string, "lead" | "member">;
};

type Role = "lead" | "member";

/** Everything the team methods need from the server; each call is made for `actor`, who the server's rules check. */
export type TeamHost = {
  members(actor: Ctx["actor"]): MembersView | undefined;
  invite(
    actor: Ctx["actor"],
    input: { email: string; role: string },
  ): Promise<{ id: string; email: string; path: string; mail: MailOutcome }>;
  resend(actor: Ctx["actor"], id: string): Promise<{ email: string; mail: MailOutcome }>;
  cancel(actor: Ctx["actor"], id: string): void;
  changeRole(actor: Ctx["actor"], userId: string, role: string): { name: string };
  remove(actor: Ctx["actor"], userId: string): { name: string };
  projectTeam(actor: Ctx["actor"], projectId: string): TeamView | undefined;
  clientTeam(actor: Ctx["actor"], clientId: string): TeamView | undefined;
  assignProject(actor: Ctx["actor"], projectId: string, userId: string, role: Role): { name: string };
  unassignProject(actor: Ctx["actor"], projectId: string, userId: string): { name: string; wasLead: boolean };
  assignClient(actor: Ctx["actor"], clientId: string, userId: string, role: Role): { name: string };
  unassignClient(actor: Ctx["actor"], clientId: string, userId: string): { name: string; wasLead: boolean };
  access(actor: Ctx["actor"], userId: string): MemberAccessView | undefined;
  setAssignments(
    actor: Ctx["actor"],
    userId: string,
    input: { clients: Record<string, Role | null>; projects: Record<string, Role | null> },
  ): { name: string; added: number; changed: number; removed: number };
};

const host = (ctx: Ctx): TeamHost => {
  if (!ctx.team) throw new TrackError("Teams need a server with accounts.", { code: "team.needAccounts" });
  return ctx.team;
};

export const membersView = (_i: unknown, c: Ctx) => host(c).members(c.actor) ?? null;
export const invite = (i: { email: string; role: string }, c: Ctx) => host(c).invite(c.actor, i);
export const resendInvitation = (i: { id: string }, c: Ctx) => host(c).resend(c.actor, i.id);
export const cancelInvitation = (i: { id: string }, c: Ctx) => host(c).cancel(c.actor, i.id);
export const changeRole = (i: { userId: string; role: string }, c: Ctx) =>
  host(c).changeRole(c.actor, i.userId, i.role);
export const removeMember = (i: { userId: string }, c: Ctx) => host(c).remove(c.actor, i.userId);
export const projectTeam = (i: { projectId: string }, c: Ctx) => host(c).projectTeam(c.actor, i.projectId) ?? null;
export const clientTeam = (i: { clientId: string }, c: Ctx) => host(c).clientTeam(c.actor, i.clientId) ?? null;
export const assignProject = (i: { projectId: string; userId: string; role: Role }, c: Ctx) =>
  host(c).assignProject(c.actor, i.projectId, i.userId, i.role);
export const unassignProject = (i: { projectId: string; userId: string }, c: Ctx) =>
  host(c).unassignProject(c.actor, i.projectId, i.userId);
export const assignClient = (i: { clientId: string; userId: string; role: Role }, c: Ctx) =>
  host(c).assignClient(c.actor, i.clientId, i.userId, i.role);
export const unassignClient = (i: { clientId: string; userId: string }, c: Ctx) =>
  host(c).unassignClient(c.actor, i.clientId, i.userId);
export const memberAccess = (i: { userId: string }, c: Ctx) => host(c).access(c.actor, i.userId) ?? null;
export const setAssignments = (
  i: { userId: string; clients: Record<string, Role | null>; projects: Record<string, Role | null> },
  c: Ctx,
) => host(c).setAssignments(c.actor, i.userId, { clients: i.clients, projects: i.projects });
