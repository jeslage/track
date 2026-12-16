import "server-only";
import {
  actorFor,
  cookieOnlyHeaders,
  organizationZone,
  userDashboard,
  userLocale,
  userPinned,
  userTheme,
  userZone,
} from "@track/auth";
import { type Actor, getMeta, LOCAL_ACTOR, localZone, resolveZone, type Zone } from "@track/core";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { accountsEnabled, authMode } from "@/lib/auth-mode";
import { DASHBOARD_META_KEY } from "@/lib/dashboard-layout";
import { LOCALE_COOKIE, LOCALE_META_KEY } from "@/lib/locale-cookie";
import { pickLocale } from "@/lib/locales";
import { PINNED_META_KEY, parsePinned } from "@/lib/pinned";
import { THEME_COOKIE, THEME_META_KEY } from "@/lib/theme-cookie";
import { resolveTheme } from "@/lib/themes";
import { ZONE_COOKIE } from "@/lib/zone-cookie";

export type Session = {
  actor: Actor;
  /** The signed-in account's email; null when there are no accounts. */
  email: string | null;
  /** The account's display name, when there is one. */
  name?: string | null;
  /** The zone this person's times and days are shown in. */
  zone: Zone;
  /** The zone team reports and exports cut days and months in (the organization's). */
  reportZone: Zone;
  /** The color theme (an id from `lib/themes.ts`) this person sees. */
  theme: string;
  /** The dashboard layout this person arranged (the stored JSON; null = the default, see `parseLayout`). */
  dashboard: string | null;
  /** Ids of the projects this person pinned to the dashboard, in order. */
  pinned: string[];
  /** The language (a code from `lib/locales.ts`) this person sees. */
  locale: string;
  /** Identifies this browser's login among the owner's devices. */
  sessionId: string | null;
};

/**
 * Who is asking: the signed-in owner, or null when nobody is. Without accounts it is always the local user, as
 * before. With accounts the answer comes from the session cookie, looked up in the database on every call.
 */
export const currentSession = cache(async (): Promise<Session | null> => {
  if (!accountsEnabled()) {
    // One person on their own machine: their zone is the machine's (or what they set), for reports too.
    const zone = localZone();
    const theme = resolveTheme(getMeta(THEME_META_KEY) ?? (await cookies()).get(THEME_COOKIE)?.value);
    const locale = pickLocale(
      getMeta(LOCALE_META_KEY),
      (await cookies()).get(LOCALE_COOKIE)?.value,
      (await headers()).get("accept-language"),
    );
    return {
      actor: LOCAL_ACTOR,
      email: null,
      zone,
      reportZone: zone,
      theme,
      dashboard: getMeta(DASHBOARD_META_KEY) ?? null,
      pinned: parsePinned(getMeta(PINNED_META_KEY)),
      locale,
      sessionId: null,
    };
  }
  const found = await authMode().auth.api.getSession({ headers: cookieOnlyHeaders(await headers()) });
  // Signed in but no longer a member (removed): the same as signed out.
  const actor = found ? actorFor(found.user.id) : undefined;
  if (!found || !actor) return null;
  // Their own choice, else the browser's (a cookie the app sets), else the server's.
  const zone = userZone(found.user.id) ?? resolveZone((await cookies()).get(ZONE_COOKIE)?.value);
  return {
    actor,
    email: found.user.email,
    name: found.user.name,
    zone,
    reportZone: organizationZone(),
    theme: resolveTheme(userTheme(found.user.id) ?? (await cookies()).get(THEME_COOKIE)?.value),
    dashboard: userDashboard(found.user.id) ?? null,
    pinned: parsePinned(userPinned(found.user.id)),
    locale: pickLocale(
      userLocale(found.user.id),
      (await cookies()).get(LOCALE_COOKIE)?.value,
      (await headers()).get("accept-language"),
    ),
    sessionId: found.session.id,
  };
});

/**
 * Whether a request's cookie is still a login of a member, asked again later with the headers kept from when it
 * arrived (a stream that stays open long after the request, where `headers()` no longer works).
 */
export async function sessionStillValid(requestHeaders: Headers): Promise<boolean> {
  if (!accountsEnabled()) return true;
  const found = await authMode().auth.api.getSession({ headers: cookieOnlyHeaders(requestHeaders) });
  return !!found && actorFor(found.user.id) !== undefined;
}

/** The session, or a redirect to the login page (back here afterwards). The check every page makes first. */
export async function requireSession(next?: string): Promise<Session> {
  const session = await currentSession();
  if (!session) redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  return session;
}

/** The theme for a page that may have no session (/login, /invite): the account's, else this browser's last choice. */
export async function currentTheme(): Promise<string> {
  const session = await currentSession();
  return session?.theme ?? resolveTheme((await cookies()).get(THEME_COOKIE)?.value);
}

/** The language for a page that may have no session (/login, /invite): the account's, else this browser's. */
export async function currentLocale(): Promise<string> {
  const session = await currentSession();
  if (session) return session.locale;
  return pickLocale(undefined, (await cookies()).get(LOCALE_COOKIE)?.value, (await headers()).get("accept-language"));
}
