"use server";

import {
  createResetLink,
  emailOf,
  memberName,
  RESET_LINK_SECONDS,
  releaseResetMail,
  reserveResetMail,
  resetMailRetryAt,
} from "@track/auth";
import { TrackError } from "@track/core";
import { formatClock } from "@track/core/pure";
import { MailError, mailEnabled, sendResetPasswordMail } from "@track/mail";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/lib/actions/run";
import { getMailer } from "@/lib/mailer";

/**
 * "Email me a link" on Settings: mails the signed-in person a link to choose a new password (the way to change it; a
 * session alone can't). Unlike the forgot-password page, which must answer the same for every address, this one is for
 * the person's own address, so it says what happened: sent, held back (one mail every two minutes), or why it failed.
 */
export async function emailPasswordLinkAction(): Promise<ActionResult<{ message: string }>> {
  return runAction(z.object({}), {}, async (_input, actor, zone) => {
    const clock = (d: Date) => formatClock(zone, d);
    if (!mailEnabled() || !getMailer()) throw new TrackError("This server can't send mail.");
    const userId = actor.userId;
    const email = userId ? emailOf(userId) : undefined;
    const base = process.env.BETTER_AUTH_URL?.trim();
    if (!userId || !email || !base) throw new TrackError("There is no account to send a link to.");

    const gate = reserveResetMail(userId);
    if (!gate.ok)
      throw new TrackError(
        `A link was already sent at ${clock(gate.since)}. Check your inbox and spam folder; you can ask for another at ${clock(resetMailRetryAt(gate.since))}.`,
      );
    try {
      const link = createResetLink({ email, baseUrl: base });
      await sendResetPasswordMail(
        { to: email, name: memberName(userId), link: link.url, validFor: `${RESET_LINK_SECONDS / 3600} hour` },
        getMailer(),
      );
    } catch (e) {
      releaseResetMail(userId); // a mail that didn't go out must not hold them back
      throw new TrackError(e instanceof MailError ? e.message : "The mail couldn't be sent.");
    }
    return { message: `A link is on its way to ${email}` };
  });
}
