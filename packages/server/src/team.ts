import type { TeamHost, TeamView } from "@track/api/commands/team";
import { getClientTree } from "@track/api/queries";
import {
  cancelInvitation,
  changeRole,
  createInvitation,
  invitationToResend,
  listInvitations,
  listMembers,
  removeMember,
} from "@track/auth";
import {
  type Actor,
  assignClient,
  assignmentsOf,
  assignProject,
  can,
  clientTeam,
  getProject,
  projectTeam,
  type Role,
  reachesEverything,
  setAssignments,
  unassignClient,
  unassignProject,
} from "@track/core";
import { mailEnabled } from "@track/mail";
import { mailInvitation } from "./invitation-mail";

const names = () => new Map(listMembers().map((m) => [m.userId, m.name || m.email]));
const nameOf = (userId: string) => names().get(userId) ?? "that person";

const withNames = <T extends { userId: string }>(rows: T[]) => {
  const n = names();
  return rows.map((t) => ({ ...t, name: n.get(t.userId) ?? "Someone" }));
};

/** The team methods of the API on top of @track/auth and core: every rule (who may do what) is theirs, not repeated here. */
export const teamHost: TeamHost = {
  members(actor) {
    if (!can(actor, "member:invite")) return undefined;
    return {
      canManage: can(actor, "member:manage"),
      canAssign: can(actor, "project:assign"),
      mailOn: mailEnabled(),
      members: listMembers().map((m) => {
        const mine = reachesEverything(m.role) || !can(actor, "project:assign") ? null : assignmentsOf(m.userId, actor);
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
  },
  async invite(actor, input) {
    const invitation = createInvitation({ email: input.email, role: input.role as Role }, actor);
    const mail = await mailInvitation(invitation, actor);
    return { id: invitation.id, email: invitation.email, path: `/invite/${invitation.id}`, mail };
  },
  async resend(actor, id) {
    const invitation = invitationToResend(id, actor);
    return { email: invitation.email, mail: await mailInvitation(invitation, actor) };
  },
  cancel: (actor, id) => cancelInvitation(id, actor),
  changeRole(actor, userId, role) {
    changeRole(userId, role as Role, actor);
    return { name: nameOf(userId) };
  },
  remove(actor, userId) {
    const name = nameOf(userId);
    removeMember(userId, actor);
    return { name };
  },
  projectTeam(actor, projectId): TeamView | undefined {
    if (!can(actor, "project:assign", { projectId })) return undefined;
    const members = listMembers();
    const team = withNames(projectTeam(projectId, actor));
    const on = new Set(team.map((t) => t.userId));
    const clientId = getProject(projectId, actor)?.clientId;
    const viaClient = clientId ? withNames(clientTeam(clientId)) : [];
    const viaIds = new Set(viaClient.map((t) => t.userId));
    return {
      team,
      viaClient,
      canMakeLeads: can(actor, "project:assign"),
      // Owners and admins reach every project anyway: assigning them would change nothing.
      candidates: members
        .filter((m) => !on.has(m.userId) && !viaIds.has(m.userId) && !reachesEverything(m.role))
        .map((m) => ({ userId: m.userId, name: m.name || m.email })),
    };
  },
  clientTeam(actor, clientId): TeamView | undefined {
    if (!can(actor, "project:assign", { clientId })) return undefined;
    const team = withNames(clientTeam(clientId, actor));
    const on = new Set(team.map((t) => t.userId));
    return {
      team,
      canMakeLeads: can(actor, "project:assign"),
      candidates: listMembers()
        .filter((m) => !on.has(m.userId) && !reachesEverything(m.role))
        .map((m) => ({ userId: m.userId, name: m.name || m.email })),
    };
  },
  assignProject(actor, projectId, userId, role) {
    assignProject(projectId, userId, role, actor);
    return { name: nameOf(userId) };
  },
  unassignProject(actor, projectId, userId) {
    const wasLead = projectTeam(projectId, actor).find((t) => t.userId === userId)?.role === "lead";
    unassignProject(projectId, userId, actor);
    return { name: nameOf(userId), wasLead };
  },
  assignClient(actor, clientId, userId, role) {
    assignClient(clientId, userId, role, actor);
    return { name: nameOf(userId) };
  },
  unassignClient(actor, clientId, userId) {
    const wasLead = clientTeam(clientId, actor).find((t) => t.userId === userId)?.role === "lead";
    unassignClient(clientId, userId, actor);
    return { name: nameOf(userId), wasLead };
  },
  access(actor: Actor, userId) {
    if (!can(actor, "project:assign")) return undefined;
    const m = listMembers().find((x) => x.userId === userId);
    if (!m) return undefined;
    const base = { userId: m.userId, name: m.name || m.email, email: m.email, role: m.role };
    if (reachesEverything(m.role))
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
  },
  setAssignments(actor, userId, input) {
    const done = setAssignments(userId, input, actor);
    return { name: nameOf(userId), added: done.added, changed: done.changed, removed: done.removed };
  },
};
