import { z } from "zod";

/**
 * The wire protocol between a track client (CLI, menu bar app) and a team server. Pure data and validation: no HTTP,
 * no database. Bump `PROTOCOL_VERSION` only for a breaking change; additive fields stay within a version.
 */
export const PROTOCOL_VERSION = 1;

/** Most entries in one push; larger sets go in batches. */
export const MAX_PUSH_ROWS = 200;

const id = z.string().min(1);
const iso = z.iso.datetime();
const nullableIso = iso.nullable();
const text = z.string().nullable();
// Free key/value pairs on a client or project. Additive (protocol 1): an older device sends none.
const properties = z.array(z.object({ key: z.string(), value: z.string() })).default([]);

/** Stamps every synced row has (see `syncStamps` and `stamps` in @track/db). */
const stamps = {
  createdAt: iso,
  updatedAt: iso,
  deletedAt: nullableIso,
  orgId: text,
  serverSeq: z.number().int().nonnegative().nullable(),
};

// One schema per synced table, field for field the database row; a type test in test/protocol.test.ts keeps them
// equal, so a new column can't be forgotten here. `project_paths` and `meta` are device-local and never synced.
export const clientRow = z.object({
  id,
  name: z.string().min(1),
  code: text,
  color: text,
  notes: text,
  // Additive (protocol 1): a device from before rates sends neither field.
  currency: text.default(null),
  rateCents: z.number().int().nullable().default(null),
  properties,
  ...stamps,
});

export const projectRow = z.object({
  id,
  clientId: text,
  name: z.string().min(1),
  number: z.number().int(),
  slug: text,
  color: text,
  archived: text,
  plannedMinutes: z.number().int().nullable(),
  rateCents: z.number().int().nullable().default(null),
  billable: z.boolean().default(true),
  properties,
  // Additive (protocol 1): a device from before project notes sends none. Markdown.
  notes: text.default(null),
  ...stamps,
});

export const entryRow = z.object({
  id,
  projectId: id,
  description: text,
  startedAt: iso,
  endedAt: nullableIso,
  branch: text,
  source: z.enum(["cli", "manual", "import"]),
  userId: text,
  ...stamps,
});

export type ClientRow = z.infer<typeof clientRow>;
export type ProjectRow = z.infer<typeof projectRow>;
export type EntryRow = z.infer<typeof entryRow>;

/** A row of any synced table, tagged with which one. */
export const change = z.discriminatedUnion("table", [
  z.object({ table: z.literal("client"), row: clientRow }),
  z.object({ table: z.literal("project"), row: projectRow }),
  z.object({ table: z.literal("entry"), row: entryRow }),
]);
export type Change = z.infer<typeof change>;

/** `GET /sync/pull?since=<seq>`: what changed after the cursor, oldest first. */
export const pullResponse = z.object({
  changes: z.array(change),
  /** Pass this as `since` next time; it only moves forward. */
  nextSince: z.number().int().nonnegative(),
  hasMore: z.boolean(),
});
export type PullResponse = z.infer<typeof pullResponse>;

/**
 * `POST /sync/push`. Entries only. Clients and projects go through `/sync/catalog` instead, because the server
 * numbers projects and may match them to ones it already has; they reach other devices through pull.
 */
export const pushRequest = z.object({
  protocol: z.number().int().positive(),
  entries: z.array(entryRow).max(MAX_PUSH_ROWS),
});
export type PushRequest = z.infer<typeof pushRequest>;

export const rejectReason = z.enum([
  /** The entry belongs to someone else or another organization. */
  "forbidden",
  /** The project it is tracked on isn't known to the server. */
  "missing_parent",
  /** It can't be right: it ends before it starts, or starts in the future. */
  "invalid",
]);
export type RejectReason = z.infer<typeof rejectReason>;

/** Something the server did that the user should hear about. */
export const pushNote = z.enum(["ended_by_newer_timer"]);
export type PushNote = z.infer<typeof pushNote>;

/**
 * Per pushed entry: `accepted` (stored as sent), `rewritten` (the server's row differs: it was older than what the
 * server has, or a timer clash ended it) or `rejected`. Accepted and rewritten carry the authoritative row, with its
 * `serverSeq`, for the client to adopt.
 */
export const pushResult = z.discriminatedUnion("status", [
  z.object({ status: z.literal("accepted"), id, row: entryRow }),
  z.object({ status: z.literal("rewritten"), id, row: entryRow, notes: z.array(pushNote).default([]) }),
  z.object({ status: z.literal("rejected"), id, reason: rejectReason }),
]);
export type PushResult = z.infer<typeof pushResult>;

export const pushResponse = z.object({ results: z.array(pushResult) });
export type PushResponse = z.infer<typeof pushResponse>;

/** Most clients plus most projects in one catalog request. */
export const MAX_CATALOG_ROWS = 500;

/**
 * `POST /sync/catalog`: upload clients and projects (everything that is dirty, tombstones too). The server matches
 * them to what it has (same id, else same name or slug), assigns project numbers, and answers with its own row for
 * each, to adopt. `localId` is the id the client had; when the server matched or renumbered it, `row.id` differs and
 * the client rewrites its ids.
 */
export const catalogRequest = z.object({
  protocol: z.number().int().positive(),
  clients: z.array(clientRow).max(MAX_CATALOG_ROWS),
  projects: z.array(projectRow).max(MAX_CATALOG_ROWS),
});
export type CatalogRequest = z.infer<typeof catalogRequest>;

export const catalogResponse = z.object({
  clients: z.array(z.object({ localId: id, row: clientRow })),
  projects: z.array(z.object({ localId: id, row: projectRow })),
  /** Uploaded rows the server refused (this account may not create or change them); they stay as they are locally. */
  rejected: z
    .array(z.object({ table: z.enum(["client", "project"]), localId: id, reason: z.literal("forbidden") }))
    .optional(),
});
export type CatalogResponse = z.infer<typeof catalogResponse>;

/** `GET /me`: who the token belongs to, which server this is, and the handshake. */
export const meResponse = z.object({
  protocol: z.number().int().positive(),
  userId: id,
  orgId: text,
  /** What to call this user (their email), when the server knows. */
  label: z.string().nullish(),
  /** Stable id of the server's database, so a client notices it was pointed at a different server. */
  serverId: id,
  /** Accounts: the organization role (owner, admin, member). */
  role: z.string().nullish(),
  /** Accounts: what this user may do (permission names), and the projects they can work on (null = all of them). */
  permissions: z.array(z.string()).nullish(),
  projects: z.array(id).nullish(),
  /** Accounts: the projects they lead. */
  led: z.array(id).nullish(),
  /** Accounts: the clients they work for, and the ones they lead (may create projects under). */
  clients: z.array(id).nullish(),
  ledClients: z.array(id).nullish(),
});
export type MeResponse = z.infer<typeof meResponse>;

/** Equal is fine; otherwise the older side is the one that has to update. */
export function checkProtocol(
  client: number,
  server: number = PROTOCOL_VERSION,
): "ok" | "client_too_old" | "server_too_old" {
  if (client === server) return "ok";
  return client < server ? "client_too_old" : "server_too_old";
}

/** Every request carries the client's protocol version in this header (lower case, as HTTP clients normalize it). */
export const PROTOCOL_HEADER = "x-track-protocol";

export const apiErrorCode = z.enum([
  "unauthorized",
  "bad_request",
  "client_too_old",
  "server_too_old",
  "not_found",
  "server_error",
]);
export type ApiErrorCode = z.infer<typeof apiErrorCode>;

/** The body of every non-2xx answer. */
export const apiError = z.object({ error: z.string(), code: apiErrorCode.optional() });
export type ApiError = z.infer<typeof apiError>;

/** What a server answers when the protocol header is missing or from another version; undefined when it is fine. */
export function protocolError(header: string | null | undefined): { status: number; body: ApiError } | undefined {
  const version = header === null || header === undefined ? Number.NaN : Number(header);
  if (!Number.isInteger(version) || version < 1)
    return {
      status: 400,
      body: { error: `Send the protocol version in the ${PROTOCOL_HEADER} header.`, code: "bad_request" },
    };
  const verdict = checkProtocol(version);
  if (verdict === "ok") return undefined;
  const error =
    verdict === "client_too_old"
      ? "This server is newer than your track. Update track."
      : "Your track is newer than this server. Update the server.";
  return { status: 426, body: { error, code: verdict } };
}
