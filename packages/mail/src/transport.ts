import { createTransport } from "nodemailer";
import type { MailConfig } from "./config";

/** One mail, ready to send: HTML and the same in plain text. */
export type Mail = { to: string; subject: string; html: string; text: string };

export interface Mailer {
  send(mail: Mail): Promise<void>;
}

/** A send that failed, with a message a person can act on. Never contains the SMTP password. */
export class MailError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MailError";
  }
}

// No parentheses or backslashes either: a mail library reads `a(b)@c.io` as a comment and delivers to `a@c.io`.
const ADDRESS = /^[^\s@<>"',;()\\]+@[^\s@<>"',;()\\]+\.[^\s@<>"',;()\\]+$/;
/** A subject is one line: a name with a line break in it must not be able to add headers. */
export const oneLine = (text: string) => text.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").trim();

function checked(mail: Mail): Mail {
  if (!ADDRESS.test(mail.to)) throw new MailError(`'${oneLine(mail.to)}' isn't an email address.`);
  return { ...mail, subject: oneLine(mail.subject) };
}

/** Sends over SMTP. Short timeouts: a request that sends mail is a person waiting for a page. */
export function smtpMailer(config: MailConfig): Mailer {
  const transport = createTransport({
    url: config.url,
    connectionTimeout: 5_000,
    greetingTimeout: 5_000,
    socketTimeout: 10_000,
  });
  return {
    async send(mail) {
      const ok = checked(mail);
      try {
        await transport.sendMail({ from: config.from, to: ok.to, subject: ok.subject, html: ok.html, text: ok.text });
      } catch (e) {
        const reason = e instanceof Error ? e.message : String(e);
        throw new MailError(`Couldn't send the mail: ${oneLine(reason)}`);
      }
    },
  };
}

/** Keeps mail in memory instead of sending it: for tests, and for checking what would have been sent. */
export function memoryMailer(from = "track <track@localhost>") {
  const outbox: (Mail & { from: string })[] = [];
  return {
    outbox,
    async send(mail: Mail) {
      outbox.push({ ...checked(mail), from });
    },
  } satisfies Mailer & { outbox: unknown[] };
}
