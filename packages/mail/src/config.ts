/** Where mail goes and who it is from. Both come from the environment; without them mail is off. */
export type MailConfig = { url: string; from: string };

export class MailConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MailConfigError";
  }
}

/**
 * `TRACK_SMTP_URL` (`smtp://host:1025`, `smtps://user:pass@host:465`) and `TRACK_MAIL_FROM` (`track <track@example.com>`).
 * Neither set: mail is off (undefined). One without the other, or one that can't be right, is an error at startup,
 * so a typo doesn't quietly turn mail off.
 */
export function mailConfigFromEnv(env: Record<string, string | undefined> = process.env): MailConfig | undefined {
  const url = env.TRACK_SMTP_URL?.trim();
  const from = env.TRACK_MAIL_FROM?.trim();
  if (!url && !from) return undefined;
  if (!url || !from) throw new MailConfigError("Mail needs both TRACK_SMTP_URL and TRACK_MAIL_FROM.");
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new MailConfigError(
      "TRACK_SMTP_URL isn't an address. Use smtp://host:port or smtps://user:password@host:port.",
    );
  }
  if (parsed.protocol !== "smtp:" && parsed.protocol !== "smtps:")
    throw new MailConfigError("TRACK_SMTP_URL must start with smtp:// or smtps://.");
  if (/[\r\n]/.test(from) || !/<[^<>\s]+@[^<>\s]+>$|^[^<>\s]+@[^<>\s]+$/.test(from))
    throw new MailConfigError(
      "TRACK_MAIL_FROM must be an address, e.g. track@example.com or track <track@example.com>.",
    );
  return { url, from };
}
