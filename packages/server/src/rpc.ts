import type { Ctx } from "@track/api/context";
import { createRpcHandler } from "@track/api/rpc";
import {
  actorFor,
  cookieOnlyHeaders,
  organizationZone,
  setUserDashboard,
  setUserLocale,
  setUserPinned,
  setUserTheme,
  setUserZone,
  userDashboard,
  userLocale,
  userPinned,
  userTheme,
  userZone,
} from "@track/auth";
import { LOCAL_ACTOR, localZone, resolveZone, ZONE_META_KEY } from "@track/core";
import { DASHBOARD_META_KEY } from "@track/shared/dashboard-layout";
import { pickLocale } from "@track/shared/locales";
import { PINNED_META_KEY } from "@track/shared/pinned";
import { LOCALE_META_KEY, THEME_META_KEY } from "@track/shared/preferences";
import { accountHost } from "./account";
import type { ServerConfig } from "./config";
import { teamHost } from "./team";

type Auth = {
  api: {
    getSession(args: {
      headers: Headers;
    }): Promise<{ session: { id: string }; user: { id: string; name?: string | null; email?: string | null } } | null>;
    revokeOtherSessions(args: { headers: Headers }): Promise<unknown>;
  };
};

/**
 * A person's display settings on a server with accounts: on their user row, never in the shared `meta` table (which
 * would make them the server's, and the same for everybody).
 */
export function userPrefs(userId: string) {
  return {
    get(key: string): string | null {
      switch (key) {
        case ZONE_META_KEY:
          return userZone(userId) ?? null;
        case THEME_META_KEY:
          return userTheme(userId) ?? null;
        case LOCALE_META_KEY:
          return userLocale(userId) ?? null;
        case DASHBOARD_META_KEY:
          return userDashboard(userId) ?? null;
        case PINNED_META_KEY:
          return userPinned(userId) ?? null;
        default:
          return null;
      }
    },
    set(key: string, value: string | null) {
      switch (key) {
        case ZONE_META_KEY:
          return setUserZone(userId, value);
        case THEME_META_KEY:
          return setUserTheme(userId, value);
        case LOCALE_META_KEY:
          return setUserLocale(userId, value);
        case DASHBOARD_META_KEY:
          return setUserDashboard(userId, value);
        case PINNED_META_KEY:
          return setUserPinned(userId, value);
        default:
          throw new Error(`There is no per-person setting '${key}'.`);
      }
    },
  };
}

/** The zone the browser says it is in (the dashboard sets the same `tz` cookie); undefined when there is none. */
const zoneCookie = (request: Request): string | undefined => {
  const raw = /(?:^|;\s*)tz=([^;]+)/.exec(request.headers.get("cookie") ?? "")?.[1];
  return raw ? decodeURIComponent(raw) : undefined;
};

/**
 * Accounts mode: the browser's session cookie says who asks (never a bearer token, so a device login can't be used here
 * and `cookieOnlyHeaders` keeps it that way). The call must come from this site: a request with an `Origin` of another
 * site is refused, so a page elsewhere can't make the browser act (the body must be JSON too, which a plain form can't
 * send). Their zone and language are their own settings, else the browser's, else the server's.
 */
export function accountsRpc(auth: Auth, baseUrl: string) {
  const origin = new URL(baseUrl).origin;
  return createRpcHandler(async (request): Promise<Ctx | undefined> => {
    const from = request.headers.get("origin");
    if (from && from !== origin) return undefined;
    if (!request.headers.get("content-type")?.startsWith("application/json")) return undefined;
    const session = await auth.api.getSession({ headers: cookieOnlyHeaders(request.headers) });
    const actor = session ? actorFor(session.user.id) : undefined;
    if (!session || !actor) return undefined; // signed out, or no longer a member
    const id = session.user.id;
    const zone = userZone(id) ?? resolveZone(zoneCookie(request));
    return {
      actor,
      zone,
      accountHost: accountHost({ actor, sessionId: session.session.id, zone, headers: request.headers, auth }),
      reportZone: organizationZone(),
      prefs: userPrefs(id),
      team: teamHost,
      account: { name: session.user.name ?? "", email: session.user.email ?? "" },
      locale: pickLocale(userLocale(id), undefined, request.headers.get("accept-language")),
    };
  });
}

/**
 * Whether these request headers still belong to a signed-in member (the session cookie only, like the RPC). For streams,
 * which have to be asked again and again because they outlive the request that opened them.
 */
export function accountsSessionValid(auth: Auth) {
  return async (headers: Headers): Promise<boolean> => {
    const session = await auth.api.getSession({ headers: cookieOnlyHeaders(headers) });
    return Boolean(session && actorFor(session.user.id));
  };
}

/** The shared-token mode: whoever sends the token is the server's one user, who may do everything. */
export function tokenRpc(config: ServerConfig) {
  return createRpcHandler((request): Ctx | undefined => {
    const bearer = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!bearer || bearer !== config.token) return undefined;
    return {
      actor: LOCAL_ACTOR,
      zone: localZone(),
      locale: pickLocale(undefined, undefined, request.headers.get("accept-language")),
    };
  });
}
