import "server-only";
import "./db";
import { type Invitation, memberName, organizationName, organizationZone, reserveInvitationMail } from "@track/auth";
import { type Actor, ROLE_LABELS, type Role, TrackError } from "@track/core";
import { formatDay } from "@track/core/pure";
import { MailError, sendInvitationMail } from "@track/mail";
import { getMailer } from "@/lib/mailer";

/** What happened to the mail of an invitation: not set up, sent, or failed (the invitation itself always stands). */
export type MailOutcome = { status: "off" } | { status: "sent" } | { status: "failed"; error: string };

/** The link in the mail: always built from the configured address, never from the request that asked for it. */
export function invitationLink(id: string): string | undefined {
  const base = process.env.BETTER_AUTH_URL?.trim(); // the same setting the sign-in cookies and device login use
  return base ? `${base.replace(/\/+$/, "")}/invite/${id}` : undefined;
}

/** Mails an invitation (or sends it again). Never throws: a failure is reported, and the link can still be copied. */
export async function mailInvitation(
  invitation: Invitation,
  actor: Actor,
  /** How a broken rule (the hourly mail limit) is worded; default: core's English message. */
  explain: (e: TrackError) => string = (e) => e.message,
  /** The text of a failure with no message of its own. */
  failed = "The mail couldn't be sent.",
): Promise<MailOutcome> {
  const mailer = getMailer();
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
    if (e instanceof TrackError) return { status: "failed", error: explain(e) };
    if (e instanceof MailError) return { status: "failed", error: e.message };
    console.error("invitation mail failed:", e instanceof Error ? e.message : e);
    return { status: "failed", error: failed };
  }
}
