import "server-only";
import { RESET_LINK_SECONDS } from "@track/auth";
import { mailEnabled, sendPasswordChangedMail, sendResetPasswordMail } from "@track/mail";
import { startAuthMode } from "@track/server";
import { nextCookies } from "better-auth/next-js";
import { serverMode } from "@/lib/db";

// One per process, however many route bundles load this file.
const key = Symbol.for("track.authMode");
const g = globalThis as unknown as Record<symbol, ReturnType<typeof startAuthMode> | undefined>;

/** Whether this dashboard has accounts (`BETTER_AUTH_SECRET`); otherwise it is open, as it always was. */
export const accountsEnabled = () => serverMode.mode === "auth";

/** The auth instance and the sync authenticator. Opens the database on first use. Only in accounts mode. */
export function authMode() {
  if (serverMode.mode !== "auth") throw new Error("This dashboard has no accounts (BETTER_AUTH_SECRET is not set).");
  const { config } = serverMode;
  // nextCookies() must come last so cookies set by auth calls made from server actions are applied.
  g[key] ??= startAuthMode(config, serverMode.formerUsers, {
    plugins: [nextCookies()],
    // "Forgot password" needs mail: without it that flow stays off.
    sendResetPassword: mailEnabled()
      ? ({ to, name, url }) =>
          sendResetPasswordMail({ to, name, link: url, validFor: `${RESET_LINK_SECONDS / 3600} hour` })
      : undefined,
    // A changed password is mailed to the person, so a change they didn't make is noticed.
    onPasswordChanged: mailEnabled()
      ? ({ to, name }) =>
          sendPasswordChangedMail({
            to,
            name,
            changedAt: new Date().toLocaleString("en-GB", {
              dateStyle: "long",
              timeStyle: "short",
              timeZoneName: "short",
            }),
            resetLink: `${config.baseUrl.replace(/\/+$/, "")}/forgot-password`,
          })
      : undefined,
  });
  return g[key];
}
