import "server-only";
import { type Actor, LOCAL_ACTOR, ownerActor } from "@track/core";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { accountsEnabled, authMode } from "@/lib/auth-mode";

export type Session = {
  actor: Actor;
  /** The signed-in account's email; null when there are no accounts. */
  email: string | null;
  /** Identifies this browser's login among the owner's devices. */
  token: string | null;
};

/**
 * Who is asking: the signed-in owner, or null when nobody is. Without accounts it is always the local user, as
 * before. With accounts the answer comes from the session cookie, looked up in the database on every call.
 */
export async function currentSession(): Promise<Session | null> {
  if (!accountsEnabled()) return { actor: LOCAL_ACTOR, email: null, token: null };
  const found = await authMode().auth.api.getSession({ headers: await headers() });
  return found ? { actor: ownerActor(found.user.id), email: found.user.email, token: found.session.token } : null;
}

/** The session, or a redirect to the login page (back here afterwards). The check every page makes first. */
export async function requireSession(next?: string): Promise<Session> {
  const session = await currentSession();
  if (!session) redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  return session;
}
