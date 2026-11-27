import "server-only";
import { defaultMailer, type Mailer } from "@track/mail";

/** The mailer this server uses, or undefined when mail isn't set up. One place, so tests can put their own in. */
export const getMailer = (): Mailer | undefined => defaultMailer();
