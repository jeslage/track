// Calls to the accounts endpoints (/api/auth/*) from the browser. Plain fetch, same origin, so the session cookie goes
// along. No server imports: this is bundled into client components.

export type AuthResult = { ok: true } | { ok: false; error: string };

async function call(
  path: string,
  init: { json?: unknown; headers?: Record<string, string> } = {},
): Promise<AuthResult> {
  let response: Response;
  try {
    response = await fetch(`/api/auth${path}`, {
      method: init.json === undefined ? "GET" : "POST",
      headers: init.json === undefined ? init.headers : { "content-type": "application/json", ...init.headers },
      body: init.json === undefined ? undefined : JSON.stringify(init.json),
      credentials: "same-origin",
    });
  } catch {
    return { ok: false, error: "Can't reach the server." };
  }
  if (response.ok) return { ok: true };
  let body: { message?: string; error_description?: string; error?: string } = {};
  try {
    body = await response.json();
  } catch {}
  return {
    ok: false,
    error: body.message ?? body.error_description ?? body.error ?? `That didn't work (${response.status}).`,
  };
}

/** `setupCode` is the code from the server's log, which a server other people can reach wants for the first account. */
export const signUp = (name: string, email: string, password: string, setupCode?: string) =>
  call("/sign-up/email", {
    json: { name, email, password },
    headers: setupCode ? { "x-track-setup-code": setupCode } : undefined,
  });
export const signIn = (email: string, password: string) => call("/sign-in/email", { json: { email, password } });
export const signOut = () => call("/sign-out", { json: {} });

/** A `track login` shows a code; the owner opens it here (claims it), then approves or denies. */
export async function answerDevice(userCode: string, approve: boolean): Promise<AuthResult> {
  const claimed = await call(`/device?user_code=${encodeURIComponent(userCode)}`);
  if (!claimed.ok) return claimed;
  return call(approve ? "/device/approve" : "/device/deny", { json: { userCode } });
}

/** Joins through an invitation link: the invitation's id travels in a header, and the email must be the invited one. */
export const signUpInvited = (name: string, email: string, password: string, invitationId: string) =>
  call("/sign-up/email", {
    json: { name, email, password },
    headers: { "x-track-invitation": invitationId },
  });

/** Asks for a reset mail. The server answers the same whether or not the address has an account. */
export const requestPasswordReset = (email: string) =>
  call("/request-password-reset", { json: { email, redirectTo: "/reset-password" } });

/** Sets the new password with the token from the mailed link. */
export const resetPassword = (token: string, newPassword: string) =>
  call("/reset-password", { json: { token, newPassword } });

/** Changes your display name. */
export const updateName = (name: string) => call("/update-user", { json: { name } });

/** Changes your password. With `signOutElsewhere` every other login of yours ends, devices included. */
export const changePassword = (currentPassword: string, newPassword: string, signOutElsewhere: boolean) =>
  call("/change-password", { json: { currentPassword, newPassword, revokeOtherSessions: signOutElsewhere } });
