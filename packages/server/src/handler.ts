import { createHash, timingSafeEqual } from "node:crypto";
import { type Actor, pullChanges, pushCatalog, pushEntries, scopeSummary, serverId, TrackError } from "@track/core";
import {
  type ApiError,
  catalogRequest,
  PROTOCOL_HEADER,
  PROTOCOL_VERSION,
  protocolError,
  pushRequest,
  type SyncActor,
} from "@track/sync";
import type { ServerConfig } from "./config";

/** Decides who a request is from: the actor, or undefined for "nobody" (a 401). */
export type Authenticator = (request: Request) => SyncActor | undefined | Promise<SyncActor | undefined>;

const bearerOf = (request: Request) => request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];

/** The shared-secret mode: whoever sends the token is the server's one user. */
export function tokenAuthenticator(config: ServerConfig): Authenticator {
  const actor: SyncActor = { userId: config.userId, orgId: config.orgId };
  return (request) => {
    const bearer = bearerOf(request);
    return bearer && sameToken(bearer, config.token) ? actor : undefined;
  };
}

/**
 * The account mode: a bearer token that is a live login (the CLI's device login). Only the bearer header counts, never
 * a cookie, so a web page can't make the API act on someone's browser login.
 */
export function sessionAuthenticator(
  auth: {
    api: { getSession(args: { headers: Headers }): Promise<{ user: { id: string; email?: string | null } } | null> };
  },
  /** Who the account is in the organization, asked on every request: a person who was removed stops syncing at once. */
  resolve: (userId: string) => { actor: Actor; role: string } | undefined,
): Authenticator {
  return async (request) => {
    if (!bearerOf(request)) return undefined;
    const session = await auth.api.getSession({ headers: request.headers });
    const member = session ? resolve(session.user.id) : undefined;
    if (!session || !member) return undefined;
    const { actor } = member;
    return {
      userId: session.user.id,
      orgId: actor.orgId,
      label: session.user.email ?? null,
      role: member.role,
      scope: {
        permissions: [...actor.permissions],
        projects: actor.assigned === "all" ? "all" : [...actor.assigned],
        led: [...actor.led],
        clients: [...actor.assignedClients],
        ledClients: [...actor.ledClients],
      },
    };
  };
}

/** Largest request body accepted. A full push is 200 entries, well under this. */
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const DEFAULT_PAGE = 500;
const MAX_PAGE = 1000;

const digest = (value: string) => createHash("sha256").update(value).digest();
/** Constant-time comparison (of hashes, so the length doesn't leak either). */
const sameToken = (given: string, expected: string) => timingSafeEqual(digest(given), digest(expected));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}
const fail = (status: number, body: ApiError) => json(body, status);

/**
 * The sync API as a plain `Request -> Response` function, so a Next route handler, `Bun.serve` and tests can all use
 * it. Routes (all under `/api/v1`): `GET /me`, `GET /sync/pull?since=&limit=`, `POST /sync/push`,
 * `POST /sync/catalog`. Every request needs the bearer token and the protocol header.
 *
 * The process must be a sync server (`useSyncRole`); `onChange` is called after anything was written, e.g. to tell
 * open dashboard tabs.
 */
export function createSyncHandler(who: ServerConfig | Authenticator, hooks: { onChange?: () => void } = {}) {
  const authenticate = typeof who === "function" ? who : tokenAuthenticator(who);

  return async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const route = url.pathname.replace(/\/+$/, "");
    const routes: Record<string, "GET" | "POST"> = {
      "/api/v1/me": "GET",
      "/api/v1/sync/pull": "GET",
      "/api/v1/sync/push": "POST",
      "/api/v1/sync/catalog": "POST",
    };
    const method = routes[route];
    if (!method) return fail(404, { error: "Not found.", code: "not_found" });
    if (request.method !== method) return fail(405, { error: `Use ${method}.`, code: "bad_request" });

    const actor = await authenticate(request);
    if (!actor) return fail(401, { error: "Wrong or missing token.", code: "unauthorized" });

    const mismatch = protocolError(request.headers.get(PROTOCOL_HEADER));
    if (mismatch) return fail(mismatch.status, mismatch.body);

    try {
      if (route === "/api/v1/me")
        return json({
          protocol: PROTOCOL_VERSION,
          userId: actor.userId,
          orgId: actor.orgId,
          label: actor.label ?? null,
          serverId: serverId(),
          role: actor.role ?? null,
          ...scopeSummary(actor),
        });

      if (route === "/api/v1/sync/pull") {
        const since = Number(url.searchParams.get("since") ?? 0);
        const limit = Number(url.searchParams.get("limit") ?? DEFAULT_PAGE);
        if (!Number.isInteger(since) || since < 0)
          return fail(400, { error: "since must be a whole number, 0 or more.", code: "bad_request" });
        if (!Number.isInteger(limit) || limit < 1)
          return fail(400, { error: "limit must be a whole number, 1 or more.", code: "bad_request" });
        return json(pullChanges(actor, since, Math.min(limit, MAX_PAGE)));
      }

      const body = await readJson(request);
      if (body instanceof Response) return body;

      if (route === "/api/v1/sync/push") {
        const parsed = pushRequest.safeParse(body);
        if (!parsed.success) return fail(400, { error: describe(parsed.error), code: "bad_request" });
        const results = pushEntries(actor, parsed.data.entries);
        if (results.some((r) => r.status !== "rejected")) hooks.onChange?.();
        return json({ results });
      }

      const parsed = catalogRequest.safeParse(body);
      if (!parsed.success) return fail(400, { error: describe(parsed.error), code: "bad_request" });
      const answer = pushCatalog(actor, parsed.data);
      hooks.onChange?.();
      return json(answer);
    } catch (e) {
      if (e instanceof TrackError) return fail(400, { error: e.message, code: "bad_request" });
      console.error("sync request failed:", e); // details stay in the server's log
      return fail(500, { error: "The server couldn't handle that request.", code: "server_error" });
    }
  };
}

/** Reads the body, giving up as soon as it is larger than allowed (a lying or missing content-length can't get past this). */
async function readJson(request: Request): Promise<unknown | Response> {
  const tooLarge = () => fail(413, { error: "That request is too large.", code: "bad_request" });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return tooLarge();
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      return tooLarge();
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(new TextDecoder().decode(Buffer.concat(chunks)));
  } catch {
    return fail(400, { error: "The body isn't valid JSON.", code: "bad_request" });
  }
}

/** The first problem of a failed parse, with where it is. */
function describe(error: { issues: { path: PropertyKey[]; message: string }[] }): string {
  const issue = error.issues[0];
  const where = issue?.path.length ? ` (${issue.path.join(".")})` : "";
  return `${issue?.message ?? "Invalid request."}${where}`;
}
