import { RESET_LINK_SECONDS } from "@track/auth";
import { mailEnabled, sendResetPasswordMail } from "@track/mail";

/**
 * What `createAuth` needs to switch "forgot password" on: a function that mails the link, or undefined where the server
 * can't send mail (then the flow stays off and the pages say so). A half-set mail configuration throws here, at start,
 * instead of quietly turning mail off.
 */
export function resetPasswordSender() {
  return mailEnabled()
    ? ({ to, name, url }: { to: string; name: string; url: string }) =>
        sendResetPasswordMail({ to, name, link: url, validFor: `${RESET_LINK_SECONDS / 3600} hour` })
    : undefined;
}
