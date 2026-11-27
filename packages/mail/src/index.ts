import { render } from "@react-email/render";
import type { ReactElement } from "react";
import { type MailConfig, mailConfigFromEnv } from "./config";
import InvitationMail, { type InvitationMailProps, invitationSubject } from "./templates/invitation";
import PasswordChangedMail, {
  type PasswordChangedMailProps,
  passwordChangedSubject,
} from "./templates/password-changed";
import ResetPasswordMail, { type ResetPasswordMailProps, resetPasswordSubject } from "./templates/reset-password";
import { type Mail, MailError, type Mailer, smtpMailer } from "./transport";

export * from "./config";
export { type Mail, MailError, type Mailer, memoryMailer, oneLine, smtpMailer } from "./transport";
export type { InvitationMailProps, PasswordChangedMailProps, ResetPasswordMailProps };

/** HTML and the plain-text alternative of a template. */
export async function renderMail(element: ReactElement): Promise<{ html: string; text: string }> {
  return { html: await render(element), text: await render(element, { plainText: true }) };
}

let cached: { config: MailConfig; mailer: Mailer } | undefined;

/** The mailer the environment describes, or undefined when mail is off. */
export function defaultMailer(env: Record<string, string | undefined> = process.env): Mailer | undefined {
  const config = mailConfigFromEnv(env);
  if (!config) return undefined;
  if (cached?.config.url !== config.url || cached.config.from !== config.from)
    cached = { config, mailer: smtpMailer(config) };
  return cached.mailer;
}

/** Whether this server can send mail. */
export const mailEnabled = (env: Record<string, string | undefined> = process.env): boolean =>
  mailConfigFromEnv(env) !== undefined;

function need(mailer: Mailer | undefined): Mailer {
  if (!mailer) throw new MailError("Mail isn't set up on this server (TRACK_SMTP_URL and TRACK_MAIL_FROM).");
  return mailer;
}

async function deliver(mailer: Mailer, to: string, subject: string, element: ReactElement) {
  const { html, text } = await renderMail(element);
  const mail: Mail = { to, subject, html, text };
  await mailer.send(mail);
}

/** Mails an invitation link. Throws a `MailError` (readable) when it can't be sent. */
export async function sendInvitationMail(
  input: InvitationMailProps & { to: string },
  mailer: Mailer | undefined = defaultMailer(),
) {
  const { to, ...props } = input;
  await deliver(need(mailer), to, invitationSubject(props), InvitationMail(props));
}

/** Mails the link that opens the reset page. */
export async function sendResetPasswordMail(
  input: ResetPasswordMailProps & { to: string },
  mailer: Mailer | undefined = defaultMailer(),
) {
  const { to, ...props } = input;
  await deliver(need(mailer), to, resetPasswordSubject, ResetPasswordMail(props));
}

/** A moment in words with its time zone, e.g. "27 November 2026, 15:42 CET". */
export const formatMailDate = (date: Date): string =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(date);

/** Tells a person their password was changed (so a change they didn't make doesn't go unnoticed). */
export async function sendPasswordChangedMail(
  input: Omit<PasswordChangedMailProps, "changedAt"> & { to: string; at?: Date },
  mailer: Mailer | undefined = defaultMailer(),
) {
  const { to, at, ...props } = input;
  await deliver(
    need(mailer),
    to,
    passwordChangedSubject,
    PasswordChangedMail({ ...props, changedAt: formatMailDate(at ?? new Date()) }),
  );
}
