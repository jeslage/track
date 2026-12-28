import type { MailOutcome } from "@track/api/commands/team";
import { type Invitation, memberName, organizationName, organizationZone, reserveInvitationMail } from "@track/auth";
import { type Actor, ROLE_LABELS, type Role, TrackError } from "@track/core";
import { formatDay } from "@track/core/pure";
import { defaultMailer, MailError, sendInvitationMail } from "@track/mail";

/** The link in the mail: always built from the configured address, never from the request that asked for it. */
export function invitationLink(id: string): string | undefined {
  const base = process.env.BETTER_AUTH_URL?.trim();
  return base ? `${base.replace(/\/+$/, "")}/invite/${id}` : undefined;
}

/** Mails an invitation (or sends it again). Never throws: a failure is reported, and the link can still be copied. */
export async function mailInvitation(invitation: Invitation, actor: Actor): Promise<MailOutcome> {
  const mailer = defaultMailer();
  const link = invitationLink(invitation.id);
  if (!mailer || !link) return { status: "off" };
  try {
    reserveInvitationMail(actor);
    await sendInvitationMail(
      {
        to: invitation.email,
        inviterName: memberName(invitation.inviterId),
        organization: organizationName(),
        role: ROLE_LABELS[(invitation.role ?? "member") as Role].toLowerCase(),
        link,
        expiresOn: formatDay(organizationZone(), invitation.expiresAt, { month: "long" }),
      },
      mailer,
    );
    return { status: "sent" };
  } catch (e) {
    if (e instanceof TrackError) return { status: "failed", error: e.message };
    if (e instanceof MailError) return { status: "failed", error: e.message };
    console.error("invitation mail failed:", e instanceof Error ? e.message : e);
    return { status: "failed", error: "The mail couldn't be sent." };
  }
}
