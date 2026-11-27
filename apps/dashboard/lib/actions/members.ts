"use server";

import {
  cancelInvitation,
  changeRole,
  createInvitation,
  invitationToResend,
  listMembers,
  removeMember,
} from "@track/auth";
import {
  assignClient,
  assignProject,
  clientTeam,
  projectTeam,
  type Role,
  setAssignments,
  TrackError,
  unassignClient,
  unassignProject,
} from "@track/core";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/lib/actions/run";
import { accountsEnabled } from "@/lib/auth-mode";
import { type MailOutcome, mailInvitation } from "@/lib/invitation-mail";
import {
  type AssignClientInput,
  type AssignInput,
  type AssignmentsInput,
  assignClientInput,
  assignInput,
  assignmentsInput,
  type ChangeRoleInput,
  changeRoleInput,
  type InviteForm,
  invitationIdInput,
  inviteForm,
  memberIdInput,
  type UnassignClientInput,
  type UnassignInput,
  unassignClientInput,
  unassignInput,
} from "@/lib/schemas";

type Done = { message: string };

/** Teams exist only on a server with accounts; without them these actions refuse instead of acting on nothing. */
const needAccounts = () => {
  if (!accountsEnabled()) throw new TrackError("Members need accounts: set BETTER_AUTH_SECRET and BETTER_AUTH_URL.");
};

const nameOf = (userId: string) => listMembers().find((m) => m.userId === userId)?.name ?? "that person";

/**
 * Makes an invitation and, when the server can send mail, mails it. The page turns the returned path into a link (it
 * knows the address it was opened at) and always shows it: the mail is a convenience, never the only way.
 */
export async function inviteAction(
  input: InviteForm,
): Promise<ActionResult<Done & { path: string; mail: MailOutcome }>> {
  return runAction(inviteForm, input, async (v, actor) => {
    needAccounts();
    const invitation = createInvitation({ email: v.email, role: v.role as Role }, actor);
    const mail = await mailInvitation(invitation, actor);
    return { message: `Invited ${invitation.email}`, path: `/invite/${invitation.id}`, mail };
  });
}

/** Sends an open invitation again (the same link, the same expiry). */
export async function resendInvitationAction(input: {
  id: string;
}): Promise<ActionResult<Done & { mail: MailOutcome }>> {
  return runAction(invitationIdInput, input, async (v, actor) => {
    needAccounts();
    const invitation = invitationToResend(v.id, actor);
    const mail = await mailInvitation(invitation, actor);
    return { message: mail.status === "sent" ? `Sent again to ${invitation.email}` : "Not sent", mail };
  });
}

export async function cancelInvitationAction(input: { id: string }): Promise<ActionResult<Done>> {
  return runAction(invitationIdInput, input, (v, actor) => {
    needAccounts();
    cancelInvitation(v.id, actor);
    return { message: "Invitation canceled" };
  });
}

export async function changeRoleAction(input: ChangeRoleInput): Promise<ActionResult<Done>> {
  return runAction(changeRoleInput, input, (v, actor) => {
    needAccounts();
    changeRole(v.userId, v.role as Role, actor);
    return { message: `${nameOf(v.userId)} is now ${v.role.replace("_", " ")}` };
  });
}

export async function removeMemberAction(input: { userId: string }): Promise<ActionResult<Done>> {
  return runAction(memberIdInput, input, (v, actor) => {
    needAccounts();
    const name = nameOf(v.userId);
    removeMember(v.userId, actor);
    return { message: `Removed ${name}` };
  });
}

export async function assignProjectAction(input: AssignInput): Promise<ActionResult<Done>> {
  return runAction(assignInput, input, (v, actor) => {
    needAccounts();
    assignProject(v.projectId, v.userId, v.role, actor);
    return { message: `${nameOf(v.userId)} is ${v.role === "lead" ? "leading" : "on"} the project` };
  });
}

export async function unassignProjectAction(input: UnassignInput): Promise<ActionResult<Done>> {
  return runAction(unassignInput, input, (v, actor) => {
    needAccounts();
    const lead = projectTeam(v.projectId, actor).find((t) => t.userId === v.userId)?.role === "lead";
    unassignProject(v.projectId, v.userId, actor);
    return { message: `${nameOf(v.userId)} is off the project${lead ? " (they were its lead)" : ""}` };
  });
}

export async function assignClientAction(input: AssignClientInput): Promise<ActionResult<Done>> {
  return runAction(assignClientInput, input, (v, actor) => {
    needAccounts();
    assignClient(v.clientId, v.userId, v.role, actor);
    return { message: `${nameOf(v.userId)} ${v.role === "lead" ? "leads" : "works for"} the client` };
  });
}

export async function unassignClientAction(input: UnassignClientInput): Promise<ActionResult<Done>> {
  return runAction(unassignClientInput, input, (v, actor) => {
    needAccounts();
    const lead = clientTeam(v.clientId, actor).find((t) => t.userId === v.userId)?.role === "lead";
    unassignClient(v.clientId, v.userId, actor);
    return { message: `${nameOf(v.userId)} is off the client${lead ? " (they were its lead)" : ""}` };
  });
}

/** Many assignments of one person in one go (the member page). */
export async function setAssignmentsAction(input: AssignmentsInput): Promise<ActionResult<Done>> {
  return runAction(assignmentsInput, input, (v, actor) => {
    needAccounts();
    const done = setAssignments(v.userId, { clients: v.clients, projects: v.projects }, actor);
    const parts = [
      done.added && `${done.added} added`,
      done.changed && `${done.changed} changed`,
      done.removed && `${done.removed} removed`,
    ].filter(Boolean);
    return { message: `${nameOf(v.userId)}: ${parts.length ? parts.join(", ") : "nothing to change"}` };
  });
}
