import type { AccountHost } from "@track/api/commands/account";
import {
  cookieOnlyHeaders,
  createResetLink,
  emailOf,
  endSession,
  listLogins,
  memberName,
  membershipOf,
  organizationName,
  organizationZone,
  RESET_LINK_SECONDS,
  releaseResetMail,
  reserveResetMail,
  resetMailRetryAt,
  setOrganizationZone,
} from "@track/auth";
import { type Actor, can, TrackError, type Zone } from "@track/core";
import { formatClock } from "@track/core/pure";
import { defaultMailer, MailError, mailEnabled, sendResetPasswordMail } from "@track/mail";
import { describeUserAgent } from "@track/shared/device-kind";

type RevokeApi = { api: { revokeOtherSessions(args: { headers: Headers }): Promise<unknown> } };

/** The signed-in person's own account for one request: their logins, and the mailed link to change the password. */
export function accountHost(who: {
  actor: Actor;
  sessionId: string;
  zone: Zone;
  headers: Headers;
  auth: RevokeApi;
}): AccountHost {
  const userId = who.actor.userId;
  return {
    organizationZone: () => ({ zone: organizationZone(), canEdit: can(who.actor, "org:update") }),
    setOrganizationZone(zone) {
      if (!zone) throw new TrackError("Choose a time zone.", { code: "orgZone.choose" });
      setOrganizationZone(zone, who.actor); // checks org:update itself
      return { zone };
    },
    details() {
      const membership = userId ? membershipOf(userId) : undefined;
      return {
        name: userId ? memberName(userId) : "",
        email: (userId && emailOf(userId)) || "",
        role: membership?.role ?? "",
        organization: organizationName(),
        mailOn: mailEnabled(),
      };
    },
    devices() {
      // Only what the page needs. Never the token: it is a working login.
      return (userId ? listLogins(userId) : [])
        .map((s) => ({
          id: s.id,
          ...describeUserAgent(s.userAgent),
          createdAt: s.createdAt.toISOString(),
          updatedAt: s.updatedAt.toISOString(),
          expiresAt: s.expiresAt.toISOString(),
          current: s.id === who.sessionId,
        }))
        .sort((a, b) => Number(b.current) - Number(a.current) || b.updatedAt.localeCompare(a.updatedAt));
    },
    revokeDevice(id) {
      const device = (userId ? listLogins(userId) : []).find((s) => s.id === id);
      if (!device) throw new TrackError("That device is already logged out.", { code: "devices.alreadyLoggedOut" });
      endSession(device.id);
      return { name: describeUserAgent(device.userAgent).name };
    },
    async revokeOthers() {
      const before = userId ? listLogins(userId) : [];
      await who.auth.api.revokeOtherSessions({ headers: cookieOnlyHeaders(who.headers) });
      return { count: Math.max(before.length - 1, 0) };
    },
    async emailPasswordLink() {
      const mailer = defaultMailer();
      if (!mailEnabled() || !mailer) throw new TrackError("This server can't send mail.", { code: "account.noMail" });
      const email = userId ? emailOf(userId) : undefined;
      const base = process.env.BETTER_AUTH_URL?.trim();
      if (!userId || !email || !base)
        throw new TrackError("There is no account to send a link to.", { code: "account.noAccount" });
      const gate = reserveResetMail(userId);
      if (!gate.ok) {
        const clock = (d: Date) => formatClock(who.zone, d);
        throw new TrackError("A link was already sent a moment ago.", {
          code: "account.alreadySent",
          params: { since: clock(gate.since), retry: clock(resetMailRetryAt(gate.since)) },
        });
      }
      try {
        const link = createResetLink({ email, baseUrl: base });
        await sendResetPasswordMail(
          { to: email, name: memberName(userId), link: link.url, validFor: `${RESET_LINK_SECONDS / 3600} hour` },
          mailer,
        );
      } catch (e) {
        releaseResetMail(userId); // a mail that didn't go out must not hold them back
        if (e instanceof MailError) throw new TrackError(e.message);
        throw new TrackError("The mail couldn't be sent.", { code: "account.mailFailed" });
      }
      return { email };
    },
  };
}
