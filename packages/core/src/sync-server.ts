import { type Client, clients, type Db, entries, getDb, projectMembers, projects } from "@track/db";
import {
  type CatalogAction,
  type CatalogResponse,
  type ClientRow,
  canSee,
  type EntryRow,
  FUTURE_TOLERANCE_MS,
  type ProjectRow,
  type PullResponse,
  type PushResult,
  pagePull,
  planCatalog,
  pushStatus,
  resolveEntryPush,
  type SyncActor,
} from "@track/sync";
import { and, asc, eq, gt, inArray, isNull, ne, type SQL, sql } from "drizzle-orm";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import { type Actor, can, canCreateProject, PERMISSIONS, type Permission } from "./actor";
import { suggestClientCode } from "./clients";
import { TrackError } from "./errors";
import { getMeta, setMeta } from "./meta";
import { keepTimeOfClientPeople, nextProjectNumber, projectKey, workersOn } from "./projects";
import { projectScope, visibleProjectIds } from "./scope";
import { claimLocalRows, putRow, renumber, syncRole } from "./store";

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

/**
 * The core actor behind a sync actor: a member's role permissions and projects, or (the shared-token server's one
 * user, who has no scope) every right on every project.
 */
export function coreActorOf(actor: SyncActor): Actor {
  const s = actor.scope;
  const known = new Set(Object.keys(PERMISSIONS));
  return {
    userId: actor.userId,
    orgId: actor.orgId,
    permissions: new Set((s ? s.permissions.filter((p) => known.has(p)) : [...known]) as Permission[]),
    assigned: !s || s.projects === "all" ? "all" : new Set(s.projects),
    led: new Set(s?.led ?? []),
    assignedClients: new Set(s?.clients ?? []),
    ledClients: new Set(s?.ledClients ?? []),
  };
}

/** What a member's device is told about itself (`/me`): its role's permissions and the projects it can work on. */
export function scopeSummary(actor: SyncActor): {
  permissions: string[];
  projects: string[] | null;
  led: string[];
  clients: string[];
  ledClients: string[];
} {
  const who = coreActorOf(actor);
  const ids = visibleProjectIds(who);
  return {
    permissions: [...who.permissions],
    projects: ids === "all" ? null : [...ids],
    led: [...who.led],
    clients: [...who.assignedClients],
    ledClients: [...who.ledClients],
  };
}

/**
 * A project's budget and hourly rate are for those who may see everyone's time on it (`entry:read-all`: owners,
 * admins, its leads), as in the dashboard. Everybody else gets the project without them. Whoever may edit a project
 * has the right (leading grants both), so a device never uploads the blank it was given.
 */
const withBudgetFor = <P extends { id: string; plannedMinutes: number | null; rateCents: number | null }>(
  who: Actor,
  row: P,
): P =>
  (row.plannedMinutes === null && row.rateCents === null) || can(who, "entry:read-all", { projectId: row.id })
    ? row
    : { ...row, plannedMinutes: null, rateCents: null };

/** A client's default rate is blanked like a project's (leading the client grants `entry:read-all`; editing needs `client:manage`, which includes it). */
const withRateFor = <C extends { id: string; rateCents: number | null }>(who: Actor, row: C): C =>
  row.rateCents === null || can(who, "entry:read-all", { clientId: row.id }) ? row : { ...row, rateCents: null };

/** Rows of the actor's organization (a single-user server has none: NULL matches NULL). */
const inOrg = (column: AnySQLiteColumn, actor: SyncActor): SQL =>
  actor.orgId === null ? isNull(column) : (eq(column, actor.orgId) as SQL);

/**
 * One page of changes after `since` that the actor may see: the projects they work on, the clients of those, and
 * their own entries on them (a device holds one person's time; the team view is the dashboard's). Scoped in the query,
 * because a page must be full of rows the actor gets, or the cursor would skip past ones it should have.
 */
export function pullChanges(actor: SyncActor, since: number, limit: number): PullResponse {
  assertServer();
  const db = getDb();
  const who = coreActorOf(actor);
  const visible = visibleProjectIds(who);
  const visibleClients =
    visible === "all"
      ? "all"
      : new Set([
          ...who.assignedClients,
          ...db
            .select({ id: projects.clientId })
            .from(projects)
            .where(projectScope(who))
            .all()
            .map((r) => r.id)
            .filter((id): id is string => id !== null),
        ]);
  // Each table over-fetches by one, which is enough to know whether there is more, and keeps the merged order exact.
  const take = limit + 1;
  const rows = {
    client: db
      .select()
      .from(clients)
      .where(
        and(
          gt(clients.serverSeq, since),
          inOrg(clients.orgId, actor),
          visibleClients === "all"
            ? undefined
            : visibleClients.size
              ? inArray(clients.id, [...visibleClients])
              : sql`0`,
        ),
      )
      .orderBy(asc(clients.serverSeq))
      .limit(take)
      .all(),
    project: db
      .select()
      .from(projects)
      .where(and(gt(projects.serverSeq, since), inOrg(projects.orgId, actor), projectScope(who)))
      .orderBy(asc(projects.serverSeq))
      .limit(take)
      .all(),
    entry: db
      .select()
      .from(entries)
      .where(
        and(
          gt(entries.serverSeq, since),
          inOrg(entries.orgId, actor),
          eq(entries.userId, actor.userId),
          visible === "all" ? undefined : visible.size ? inArray(entries.projectId, [...visible]) : sql`0`,
        ),
      )
      .orderBy(asc(entries.serverSeq))
      .limit(take)
      .all(),
  };
  const changes = [
    ...rows.client.map((row) => ({ table: "client" as const, row: withRateFor(who, row) })),
    ...rows.project.map((row) => ({ table: "project" as const, row: withBudgetFor(who, row) })),
    ...rows.entry.map((row) => ({ table: "entry" as const, row })),
  ].filter((change) => canSee(actor, change, { projects: visible, clients: visibleClients }));
  return pagePull(changes, since, limit);
}

const projectExists = (db: Db, actor: SyncActor, id: string) =>
  db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, id), inOrg(projects.orgId, actor)))
    .get() !== undefined;

/** May this actor track on the project: allowed to track at all, and assigned to it (leading counts). */
const mayTrackOn = (who: Actor, projectId: string) =>
  can(who, "entry:track") && (who.assigned === "all" || who.assigned.has(projectId) || who.led.has(projectId));

/** Stores the entries a client pushed, one decision each (see `resolveEntryPush`), all in one transaction. */
export function pushEntries(actor: SyncActor, pushed: EntryRow[], now = new Date().toISOString()): PushResult[] {
  assertServer();
  const who = coreActorOf(actor);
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
        allowed: mayTrackOn(who, incoming.projectId),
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
export function pushCatalog(
  actor: SyncActor,
  uploaded: { clients: ClientRow[]; projects: ProjectRow[] },
): CatalogResponse {
  assertServer();
  // A clock far ahead would win every later edit of the row: like entries, such a time counts as now.
  const horizon = Date.now() + FUTURE_TOLERANCE_MS;
  const sane = <T extends { updatedAt: string }>(row: T): T =>
    Date.parse(row.updatedAt) > horizon ? { ...row, updatedAt: new Date().toISOString() } : row;
  const rows = { clients: uploaded.clients.map(sane), projects: uploaded.projects.map(sane) };
  const owner = { orgId: actor.orgId, serverSeq: null };
  const who = coreActorOf(actor);
  const visible = visibleProjectIds(who);
  const seesProject = (id: string) => visible === "all" || visible.has(id);
  return getDb().transaction((tx) => {
    const serverClients = tx.select().from(clients).where(inOrg(clients.orgId, actor)).all();
    const serverProjects = tx.select().from(projects).where(inOrg(projects.orgId, actor)).all();
    const plan = planCatalog({ ...rows, serverClients, serverProjects });
    const names = new Set(serverClients.map((c) => c.name));
    const rejected: CatalogRejection[] = [];
    const key = (p: (typeof serverProjects)[number]) =>
      projectKey({ number: p.number, client: serverClients.find((c) => c.id === p.clientId) ?? null }).toLowerCase();
    const seesClient = (id: string) =>
      visible === "all" ||
      who.assignedClients.has(id) ||
      serverProjects.some((p) => p.clientId === id && seesProject(p.id));
    const clientExists = (id: string) =>
      tx
        .select({ id: clients.id })
        .from(clients)
        .where(and(eq(clients.id, id), inOrg(clients.orgId, actor)))
        .get() !== undefined;

    // Every uploaded row needs the right to do what it does. A row that only reads (the server has it already, or has
    // a newer one) needs no right but seeing it. Refused rows are reported and left alone.
    const clientAnswers: CatalogResponse["clients"] = [];
    for (const { local, action } of plan.clients) {
      const stored = serverClients.find((c) => c.id === action.serverId);
      const readOnly = action.kind === "match" || (action.kind === "update" && stored && !newer(local, stored));
      const allowed = readOnly ? stored !== undefined && seesClient(stored.id) : can(who, "client:manage");
      if (!allowed) {
        rejected.push({ table: "client", localId: local.id, reason: "forbidden" });
        continue;
      }
      clientAnswers.push({ localId: local.id, row: applyClient(tx, local, action, serverClients, names, owner) });
    }

    const projectAnswers: CatalogResponse["projects"] = [];
    for (const { local, action, clientId } of plan.projects) {
      const stored = serverProjects.find((p) => p.id === action.serverId);
      let allowed: boolean;
      if (!stored || action.kind === "create") allowed = canCreateProject(who, clientId);
      else if (action.kind === "match" || !newer(local, stored)) allowed = seesProject(stored.id);
      else {
        const deleting = local.deletedAt !== null && stored.deletedAt === null;
        const restoring = local.deletedAt === null && stored.deletedAt !== null;
        const renaming = local.deletedAt === null && local.name.trim().toLowerCase() !== stored.name.toLowerCase();
        allowed =
          seesProject(stored.id) &&
          can(who, "project:update", { projectId: stored.id }) &&
          (clientId === stored.clientId || canCreateProject(who, clientId)) && // moving under a client is creating there
          (!deleting || can(who, "project:delete")) &&
          (!restoring || can(who, "project:delete")) && // bringing back a deleted project is as big as deleting it
          // names are unique per client, as in `updateProject`
          !(
            renaming &&
            serverProjects.some(
              (p) =>
                p.id !== stored.id &&
                p.deletedAt === null &&
                (key(p) === local.name.trim().toLowerCase() || // another project's key
                  (p.clientId === clientId && p.name.toLowerCase() === local.name.trim().toLowerCase())),
            )
          );
      }
      // A project can't go under a client the server doesn't have (one that was refused above, say).
      if (allowed && clientId !== null && !clientExists(clientId)) allowed = false;
      if (!allowed) {
        rejected.push({ table: "project", localId: local.id, reason: "forbidden" });
        continue;
      }
      if (stored && action.kind === "match") {
        projectAnswers.push({ localId: local.id, row: withBudgetFor(who, stored) });
        continue;
      }
      if (stored && action.kind === "update") {
        if (!newer(local, stored)) {
          projectAnswers.push({ localId: local.id, row: withBudgetFor(who, stored) });
          continue;
        }
        const number =
          (local.clientId === stored.clientId && local.number === stored.number) ||
          numberFree(tx, clientId, local.number, stored.id)
            ? local.number
            : nextProjectNumber(clientId, actor.orgId);
        projectAnswers.push({
          localId: local.id,
          row: putRow(projects, { ...local, ...owner, clientId, number }, tx),
        });
        if (clientId !== stored.clientId) {
          // Those who reached it only through the old client keep the time they tracked on it (as in `updateProject`),
          // or their entries on it would stop arriving and their pushes would be refused.
          keepTimeOfClientPeople(tx, stored.id, workersOn(tx, stored.id), stored.clientId, clientId);
          // Its members get the clients of their projects only: a client it just moved to has to be sent to them again.
          if (clientId !== null) renumber(clients, eq(clients.id, clientId), tx);
        }
        continue;
      }
      assertIdFree(tx, projects, action.serverId);
      const number =
        local.number > 0 && numberFree(tx, clientId, local.number, local.id)
          ? local.number
          : nextProjectNumber(clientId, actor.orgId);
      const row = putRow(projects, { ...local, ...owner, id: action.serverId, clientId, number }, tx);
      // Whoever can't reach every project anyway leads the one they made (owners and admins need no row).
      if (who.assigned !== "all" && local.deletedAt === null)
        tx.insert(projectMembers).values({ projectId: row.id, userId: actor.userId, role: "lead" }).run();
      projectAnswers.push({ localId: local.id, row });
    }

    return { clients: clientAnswers, projects: projectAnswers, rejected };
  });
}

type CatalogRejection = NonNullable<CatalogResponse["rejected"]>[number];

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
