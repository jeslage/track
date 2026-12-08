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
import { errorText } from "@/lib/error-text";
import { type MailOutcome, mailInvitation } from "@/lib/invitation-mail";
import type { Translate } from "@/lib/messages";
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
const needAccounts = (t: Translate) => {
  if (!accountsEnabled()) throw new TrackError(t("members.needAccounts"));
};

const nameOf = (userId: string, t: Translate) =>
  listMembers().find((m) => m.userId === userId)?.name ?? t("members.thatPerson");

/**
 * Makes an invitation and, when the server can send mail, mails it. The page turns the returned path into a link (it
 * knows the address it was opened at) and always shows it: the mail is a convenience, never the only way.
 */
export async function inviteAction(
  input: InviteForm,
): Promise<ActionResult<Done & { path: string; mail: MailOutcome }>> {
  return runAction(inviteForm, input, async (v, actor, _zone, t, tr) => {
    needAccounts(t);
    const invitation = createInvitation({ email: v.email, role: v.role as Role }, actor);
    const mail = await mailInvitation(invitation, actor, (e) => errorText(tr("errors"), e), t("members.mailFailed"));
    return { message: t("members.invited", { email: invitation.email }), path: `/invite/${invitation.id}`, mail };
  });
}

/** Sends an open invitation again (the same link, the same expiry). */
export async function resendInvitationAction(input: {
  id: string;
}): Promise<ActionResult<Done & { mail: MailOutcome }>> {
  return runAction(invitationIdInput, input, async (v, actor, _zone, t, tr) => {
    needAccounts(t);
    const invitation = invitationToResend(v.id, actor);
    const mail = await mailInvitation(invitation, actor, (e) => errorText(tr("errors"), e), t("members.mailFailed"));
    return {
      message: mail.status === "sent" ? t("members.resent", { email: invitation.email }) : t("members.notSent"),
      mail,
    };
  });
}

export async function cancelInvitationAction(input: { id: string }): Promise<ActionResult<Done>> {
  return runAction(invitationIdInput, input, (v, actor, _zone, t) => {
    needAccounts(t);
    cancelInvitation(v.id, actor);
    return { message: t("members.canceled") };
  });
}

export async function changeRoleAction(input: ChangeRoleInput): Promise<ActionResult<Done>> {
  return runAction(changeRoleInput, input, (v, actor, _zone, t) => {
    needAccounts(t);
    changeRole(v.userId, v.role as Role, actor);
    return { message: t("members.roleNow", { name: nameOf(v.userId, t), role: t(`members.role.${v.role}`) }) };
  });
}

export async function removeMemberAction(input: { userId: string }): Promise<ActionResult<Done>> {
  return runAction(memberIdInput, input, (v, actor, _zone, t) => {
    needAccounts(t);
    const name = nameOf(v.userId, t);
    removeMember(v.userId, actor);
    return { message: t("members.removed", { name }) };
  });
}

export async function assignProjectAction(input: AssignInput): Promise<ActionResult<Done>> {
  return runAction(assignInput, input, (v, actor, _zone, t) => {
    needAccounts(t);
    assignProject(v.projectId, v.userId, v.role, actor);
    return {
      message: t(v.role === "lead" ? "members.projectLead" : "members.projectMember", { name: nameOf(v.userId, t) }),
    };
  });
}

export async function unassignProjectAction(input: UnassignInput): Promise<ActionResult<Done>> {
  return runAction(unassignInput, input, (v, actor, _zone, t) => {
    needAccounts(t);
    const lead = projectTeam(v.projectId, actor).find((t) => t.userId === v.userId)?.role === "lead";
    unassignProject(v.projectId, v.userId, actor);
    return { message: t(lead ? "members.offProjectLead" : "members.offProject", { name: nameOf(v.userId, t) }) };
  });
}

export async function assignClientAction(input: AssignClientInput): Promise<ActionResult<Done>> {
  return runAction(assignClientInput, input, (v, actor, _zone, t) => {
    needAccounts(t);
    assignClient(v.clientId, v.userId, v.role, actor);
    return {
      message: t(v.role === "lead" ? "members.clientLead" : "members.clientMember", { name: nameOf(v.userId, t) }),
    };
  });
}

export async function unassignClientAction(input: UnassignClientInput): Promise<ActionResult<Done>> {
  return runAction(unassignClientInput, input, (v, actor, _zone, t) => {
    needAccounts(t);
    const lead = clientTeam(v.clientId, actor).find((t) => t.userId === v.userId)?.role === "lead";
    unassignClient(v.clientId, v.userId, actor);
    return { message: t(lead ? "members.offClientLead" : "members.offClient", { name: nameOf(v.userId, t) }) };
  });
}

/** Many assignments of one person in one go (the member page). */
export async function setAssignmentsAction(input: AssignmentsInput): Promise<ActionResult<Done>> {
  return runAction(assignmentsInput, input, (v, actor, _zone, t) => {
    needAccounts(t);
    const done = setAssignments(v.userId, { clients: v.clients, projects: v.projects }, actor);
    const parts = [
      done.added && t("members.added", { count: done.added }),
      done.changed && t("members.changed", { count: done.changed }),
      done.removed && t("members.removedCount", { count: done.removed }),
    ].filter(Boolean);
    return {
      message: t("members.assignmentsDone", {
        name: nameOf(v.userId, t),
        summary: parts.length ? parts.join(", ") : t("members.nothing"),
      }),
    };
  });
}
