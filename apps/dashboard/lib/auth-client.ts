// Calls to the accounts endpoints (/api/auth/*) from the browser. Plain fetch, same origin, so the session cookie goes
// along. No server imports: this is bundled into client components.

export type AuthResult = { ok: true } | { ok: false; error: string };

async function call(path: string, init: { json?: unknown } = {}): Promise<AuthResult> {
  let response: Response;
  try {
    response = await fetch(`/api/auth${path}`, {
      method: init.json === undefined ? "GET" : "POST",
      headers: init.json === undefined ? undefined : { "content-type": "application/json" },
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

export const signUp = (name: string, email: string, password: string) =>
  call("/sign-up/email", { json: { name, email, password } });
export const signIn = (email: string, password: string) => call("/sign-in/email", { json: { email, password } });
export const signOut = () => call("/sign-out", { json: {} });

/** A `track login` shows a code; the owner opens it here (claims it), then approves or denies. */
export async function answerDevice(userCode: string, approve: boolean): Promise<AuthResult> {
  const claimed = await call(`/device?user_code=${encodeURIComponent(userCode)}`);
  if (!claimed.ok) return claimed;
  return call(approve ? "/device/approve" : "/device/deny", { json: { userCode } });
}
