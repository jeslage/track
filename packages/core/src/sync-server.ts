import { type Client, clients, type Db, entries, getDb, projects } from "@track/db";
import {
  type CatalogAction,
  type CatalogResponse,
  type ClientRow,
  canSee,
  type EntryRow,
  type ProjectRow,
  type PullResponse,
  type PushResult,
  pagePull,
  planCatalog,
  pushStatus,
  resolveEntryPush,
  type SyncActor,
} from "@track/sync";
import { and, asc, eq, gt, isNull, ne, type SQL } from "drizzle-orm";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import { suggestClientCode } from "./clients";
import { TrackError } from "./errors";
import { getMeta, setMeta } from "./meta";
import { nextProjectNumber } from "./projects";
import { claimLocalRows, putRow, syncRole } from "./store";

// What a sync server does with the database. The rules themselves are pure and live in @track/sync; this is the
// part that reads and writes. All of it needs `useSyncRole({ kind: "server", ... })`, because every row it stores
// has to be numbered.

/**
 * Every entry point starts here. Rows written to this database by something other than the API (the CLI on the
 * server's own machine, say) have no number and would never be pulled, so they are numbered first (a cheap no-op
 * when there are none).
 */
function assertServer() {
  if (syncRole().kind !== "server")
    throw new Error("Not a sync server: call useSyncRole({ kind: 'server', ... }) first.");
  claimLocalRows();
}

/** Stable id of this database as a server, created on first use. A client remembers it to notice a different server. */
export function serverId(): string {
  const existing = getMeta("server.id");
  if (existing) return existing;
  const created = crypto.randomUUID();
  setMeta("server.id", created);
  return created;
}

/** Rows of the actor's organization (a single-user server has none: NULL matches NULL). */
const inOrg = (column: AnySQLiteColumn, actor: SyncActor): SQL =>
  actor.orgId === null ? isNull(column) : (eq(column, actor.orgId) as SQL);

/** One page of changes after `since` that the actor may see (the organization's clients and projects, their own entries). */
export function pullChanges(actor: SyncActor, since: number, limit: number): PullResponse {
  assertServer();
  const db = getDb();
  // Each table over-fetches by one, which is enough to know whether there is more, and keeps the merged order exact.
  const take = limit + 1;
  const rows = {
    client: db
      .select()
      .from(clients)
      .where(and(gt(clients.serverSeq, since), inOrg(clients.orgId, actor)))
      .orderBy(asc(clients.serverSeq))
      .limit(take)
      .all(),
    project: db
      .select()
      .from(projects)
      .where(and(gt(projects.serverSeq, since), inOrg(projects.orgId, actor)))
      .orderBy(asc(projects.serverSeq))
      .limit(take)
      .all(),
    entry: db
      .select()
      .from(entries)
      .where(and(gt(entries.serverSeq, since), inOrg(entries.orgId, actor), eq(entries.userId, actor.userId)))
      .orderBy(asc(entries.serverSeq))
      .limit(take)
      .all(),
  };
  const changes = [
    ...rows.client.map((row) => ({ table: "client" as const, row })),
    ...rows.project.map((row) => ({ table: "project" as const, row })),
    ...rows.entry.map((row) => ({ table: "entry" as const, row })),
  ].filter((change) => canSee(actor, change));
  return pagePull(changes, since, limit);
}

const projectExists = (db: Db, actor: SyncActor, id: string) =>
  db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, id), inOrg(projects.orgId, actor)))
    .get() !== undefined;

/** Stores the entries a client pushed, one decision each (see `resolveEntryPush`), all in one transaction. */
export function pushEntries(actor: SyncActor, pushed: EntryRow[], now = new Date().toISOString()): PushResult[] {
  assertServer();
  return getDb().transaction((tx) =>
    pushed.map((incoming): PushResult => {
      const stored = tx.select().from(entries).where(eq(entries.id, incoming.id)).get();
      const otherRunning = tx
        .select()
        .from(entries)
        .where(
          and(
            isNull(entries.endedAt),
            isNull(entries.deletedAt),
            ne(entries.id, incoming.id),
            eq(entries.userId, actor.userId),
            inOrg(entries.orgId, actor),
          ),
        )
        .get();
      const decision = resolveEntryPush({
        incoming,
        stored,
        actor,
        parentKnown: projectExists(tx, actor, incoming.projectId),
        otherRunning,
        now,
      });

      switch (decision.kind) {
        case "reject":
          return { status: "rejected", id: incoming.id, reason: decision.reason };
        case "noop":
          return { status: "accepted", id: incoming.id, row: decision.stored };
        case "keep":
          return { status: "rewritten", id: incoming.id, row: decision.stored, notes: [] };
        default: {
          for (const other of decision.also) putRow(entries, other, tx); // the timer that has to end goes first
          const row = putRow(entries, decision.row, tx);
          return pushStatus(decision) === "accepted"
            ? { status: "accepted", id: incoming.id, row }
            : { status: "rewritten", id: incoming.id, row, notes: decision.notes };
        }
      }
    }),
  );
}

const newer = (
  a: { updatedAt: string; deletedAt: string | null },
  b: { updatedAt: string; deletedAt: string | null },
) => {
  const [x, y] = [Date.parse(a.updatedAt), Date.parse(b.updatedAt)];
  return x > y || (x === y && a.deletedAt !== null && b.deletedAt === null);
};

/** `name`, or `name (2)`, `name (3)`… when taken. Client names are unique (deleted ones too). */
function freeName(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name;
  for (let n = 2; ; n++) if (!taken.has(`${name} (${n})`)) return `${name} (${n})`;
}

/**
 * Rows are stored by id, so a create must not land on a row that exists but wasn't visible to this actor (another
 * organization's): that would overwrite it. Unreachable with one organization; this keeps it that way.
 */
function assertIdFree(db: Db, table: typeof clients | typeof projects, id: string) {
  if (db.select({ id: table.id }).from(table).where(eq(table.id, id)).get())
    throw new TrackError("That id is already used by something this account can't see.");
}

const numberFree = (db: Db, clientId: string | null, number: number, exceptId: string) =>
  db
    .select({ id: projects.id })
    .from(projects)
    .where(
      and(
        clientId === null ? isNull(projects.clientId) : eq(projects.clientId, clientId),
        eq(projects.number, number),
        ne(projects.id, exceptId),
      ),
    )
    .get() === undefined;

/**
 * Takes uploaded clients and projects (see `planCatalog`): rows the server already has are updated if the upload is
 * newer, twins are matched to the server's row, the rest are created. The server assigns the numbers: an uploaded
 * project keeps its number when it is free for its client, otherwise it gets the next one. Answers with the server's
 * row for every uploaded row.
 */
export function pushCatalog(actor: SyncActor, rows: { clients: ClientRow[]; projects: ProjectRow[] }): CatalogResponse {
  assertServer();
  const owner = { orgId: actor.orgId, serverSeq: null };
  return getDb().transaction((tx) => {
    const serverClients = tx.select().from(clients).where(inOrg(clients.orgId, actor)).all();
    const serverProjects = tx.select().from(projects).where(inOrg(projects.orgId, actor)).all();
    const plan = planCatalog({ ...rows, serverClients, serverProjects });
    const names = new Set(serverClients.map((c) => c.name));

    const clientAnswers = plan.clients.map(({ local, action }) => {
      const row = applyClient(tx, local, action, serverClients, names, owner);
      return { localId: local.id, row };
    });

    const projectAnswers = plan.projects.map(({ local, action, clientId }) => {
      const stored = serverProjects.find((p) => p.id === action.serverId);
      if (action.kind === "match" && stored) return { localId: local.id, row: stored };
      if (action.kind === "update" && stored) {
        if (!newer(local, stored)) return { localId: local.id, row: stored };
        const number =
          (local.clientId === stored.clientId && local.number === stored.number) ||
          numberFree(tx, clientId, local.number, stored.id)
            ? local.number
            : nextProjectNumber(clientId);
        return { localId: local.id, row: putRow(projects, { ...local, ...owner, clientId, number }, tx) };
      }
      assertIdFree(tx, projects, action.serverId);
      const number =
        local.number > 0 && numberFree(tx, clientId, local.number, local.id)
          ? local.number
          : nextProjectNumber(clientId);
      return {
        localId: local.id,
        row: putRow(projects, { ...local, ...owner, id: action.serverId, clientId, number }, tx),
      };
    });

    return { clients: clientAnswers, projects: projectAnswers };
  });
}

function applyClient(
  tx: Db,
  local: ClientRow,
  action: CatalogAction,
  serverClients: Client[],
  names: Set<string>,
  owner: { orgId: string | null; serverSeq: null },
): ClientRow {
  const stored = serverClients.find((c) => c.id === action.serverId);
  if (action.kind === "match" && stored) return stored;
  if (action.kind === "update" && stored) {
    // An upload that renames onto another client's name is ignored: the server's row stays.
    const clash = local.name !== stored.name && names.has(local.name);
    return newer(local, stored) && !clash ? putRow(clients, { ...local, ...owner, name: local.name }, tx) : stored;
  }
  const name = freeName(local.name, names);
  names.add(name);
  assertIdFree(tx, clients, action.serverId);
  // A live client may already use this code (another client that happens to share it): then it gets a free one.
  const codeTaken =
    local.deletedAt === null &&
    local.code !== null &&
    serverClients.some((c) => c.deletedAt === null && c.code?.toUpperCase() === local.code?.toUpperCase());
  const code = codeTaken ? suggestClientCode(name) : local.code;
  return putRow(clients, { ...local, ...owner, id: action.serverId, name, code }, tx);
}
