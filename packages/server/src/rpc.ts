import type { Ctx } from "@track/api/context";
import { createRpcHandler } from "@track/api/rpc";
import { actorFor, cookieOnlyHeaders, userLocale, userZone } from "@track/auth";
import { LOCAL_ACTOR, localZone, resolveZone } from "@track/core";
import { pickLocale } from "@track/shared/locales";
import type { ServerConfig } from "./config";

type Auth = { api: { getSession(args: { headers: Headers }): Promise<{ user: { id: string } } | null> } };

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
    return {
      actor,
      zone: userZone(id) ?? resolveZone(zoneCookie(request)),
      locale: pickLocale(userLocale(id), undefined, request.headers.get("accept-language")),
    };
  });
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
