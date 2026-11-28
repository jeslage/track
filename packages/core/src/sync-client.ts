import { clients, entries, getDb, projects } from "@track/db";
import {
  applyPull,
  applyPushResult,
  type Change,
  checkProtocol,
  type EntryRow,
  MAX_CATALOG_ROWS,
  PROTOCOL_VERSION,
  planPush,
  type RejectReason,
  type Transport,
} from "@track/sync";
import { and, eq, isNull, sql } from "drizzle-orm";
import { type Actor, PERMISSIONS, type Permission } from "./actor";
import { TrackError } from "./errors";
import { deleteMeta, getMeta, setMeta } from "./meta";
import { markAllDirty, parkNumbers, putRow, rekey, setNumber } from "./store";

// The client side of team sync: what `track sync` does to the local database. The rules are pure and live in
// @track/sync; the server is reached through a `Transport`. State lives in the local `meta` table.

const KEYS = {
  server: "sync.serverId",
  since: "sync.since",
  last: "sync.lastAt",
  lock: "sync.lock",
  authFailed: "sync.authFailed",
  user: "sync.userId",
  scope: "sync.scope",
} as const;

export type SyncState = {
  linked: boolean;
  serverId: string | null;
  since: number;
  lastSyncedAt: string | null;
  /** When the server last refused this login (revoked, expired, wrong token); null while it works. */
  authFailed: string | null;
};

export const syncState = (): SyncState => ({
  linked: getMeta(KEYS.server) !== undefined,
  serverId: getMeta(KEYS.server) ?? null,
  since: Number(getMeta(KEYS.since) ?? 0),
  lastSyncedAt: getMeta(KEYS.last) ?? null,
  authFailed: getMeta(KEYS.authFailed) ?? null,
});

/**
 * How this device syncs while logged in. `online` (the default): commands pull first and push at once, so a timer
 * started in the dashboard shows up here and one started here shows up there; offline they work on the local copy.
 * `local`: commands only touch the local database and a background sync follows changes. `TRACK_SYNC_MODE` wins.
 * Kept outside `KEYS`, so `logout --reset` doesn't forget the choice.
 */
export type SyncMode = "online" | "local";
const MODE_KEY = "sync.mode";

export function syncMode(): SyncMode {
  const raw = process.env.TRACK_SYNC_MODE ?? getMeta(MODE_KEY);
  return raw === "local" ? "local" : "online";
}
export const setSyncMode = (mode: SyncMode) => setMeta(MODE_KEY, mode);

const OFFLINE_KEY = "sync.offlineUntil";
/** A failed online attempt: commands skip the network until then (an unreachable server shouldn't slow every command). */
export const markOffline = (until: Date) => setMeta(OFFLINE_KEY, until.toISOString());
export const clearOffline = () => deleteMeta(OFFLINE_KEY);
export const offlineUntil = (): Date | undefined => {
  const raw = getMeta(OFFLINE_KEY);
  return raw ? new Date(raw) : undefined;
};

/** What the server last said this person may do, kept so commands can check it offline. */
type LinkScope = {
  role: string | null;
  permissions: string[];
  projects: string[] | null;
  led: string[];
  clients?: string[];
  ledClients?: string[];
};

/**
 * The actor of a device linked to a team server: the permissions and projects the server last reported. Undefined when
 * not linked, or when the server has no roles (a shared-token server), which leaves the local user in charge.
 */
export function linkActor(): Actor | undefined {
  const raw = getMeta(KEYS.scope);
  if (!raw) return undefined;
  const scope = JSON.parse(raw) as LinkScope;
  const known = new Set(Object.keys(PERMISSIONS));
  return {
    userId: null, // local reads stay unscoped: this database only holds this person's own time
    orgId: null,
    permissions: new Set(scope.permissions.filter((p) => known.has(p)) as Permission[]),
    assigned: scope.projects === null ? "all" : new Set(scope.projects),
    led: new Set(scope.led),
    assignedClients: new Set(scope.clients ?? []),
    ledClients: new Set(scope.ledClients ?? []),
  };
}

/** The account this database syncs as (set by the first sync), or undefined. */
export const linkedUserId = (): string | undefined => getMeta(KEYS.user);

/** Forgets the cached role and projects (after a logout: this device is no longer under a server's rules). */
export const forgetLinkScope = () => deleteMeta(KEYS.scope);

/** The role the server gave this person (owner, admin, project_owner, member), if it has roles. */
export function linkRole(): string | null {
  const raw = getMeta(KEYS.scope);
  return raw ? (JSON.parse(raw) as LinkScope).role : null;
}

/** The server refused our login. Remembered, so background syncs stop trying and `status` can say so. */
export const markAuthFailed = (now = new Date()) => setMeta(KEYS.authFailed, now.toISOString());

/** A working login again (a new `track login`, or a sync that went through). */
export const clearAuthFailed = () => deleteMeta(KEYS.authFailed);

/** Rows waiting to be pushed: those the server hasn't numbered (never synced, or edited since). */
export function pendingCount(): number {
  const db = getDb();
  return [clients, projects, entries].reduce(
    (sum, table) => sum + db.select({ id: table.id }).from(table).where(isNull(table.serverSeq)).all().length,
    0,
  );
}

/** Forgets the server (a different one is coming): clears the cursor, and every row will be pushed again. */
export function resetSync() {
  getDb().transaction((tx) => {
    for (const key of Object.values(KEYS)) deleteMeta(key);
    markAllDirty(tx);
  });
}

/** Another sync is running (or crashed less than a minute ago). */
export class SyncBusyError extends TrackError {
  constructor() {
    super("A sync is already running.");
  }
}

const LOCK_STALE_MS = 60_000;

function acquireLock(now: Date): boolean {
  return getDb().transaction(() => {
    const held = getMeta(KEYS.lock);
    if (held && now.getTime() - Date.parse(held) < LOCK_STALE_MS) return false;
    setMeta(KEYS.lock, now.toISOString());
    return true;
  });
}

/** Applies a page of pulled rows (see `applyPull`) in one transaction. */
export function applyPulled(changes: Change[], now: string) {
  let applied = 0;
  let skipped = 0;
  let endedRunning = false;
  getDb().transaction((tx) => {
    const runningBefore = tx
      .select()
      .from(entries)
      .where(and(isNull(entries.endedAt), isNull(entries.deletedAt)))
      .get();
    for (const remote of changes) {
      const table = remote.table === "client" ? clients : remote.table === "project" ? projects : entries;
      const local = tx.select().from(table).where(eq(table.id, remote.row.id)).get();
      const localRunning =
        remote.table === "entry"
          ? tx
              .select()
              .from(entries)
              .where(and(isNull(entries.endedAt), isNull(entries.deletedAt)))
              .get()
          : undefined;
      const result = applyPull({ local, remote, localRunning, now });
      if (result.action === "skip") {
        skipped++;
        continue;
      }
      for (const extra of result.extra) putRow(entries, extra, tx); // an ended local timer goes first (one running per user)
      if (result.change.table === "client") putRow(clients, result.change.row, tx);
      else if (result.change.table === "project") putRow(projects, result.change.row, tx);
      else putRow(entries, result.change.row, tx);
      applied++;
    }
    // The timer that was running here got ended by what arrived (a later one started on another device).
    if (runningBefore) {
      const after = tx.select().from(entries).where(eq(entries.id, runningBefore.id)).get();
      endedRunning = after !== undefined && after.endedAt !== null && after.deletedAt === null;
    }
  });
  return { applied, skipped, endedRunning };
}

export type SyncSummary = {
  /** Clients and projects uploaded, and how many the server matched to ones it already had (their ids changed). */
  catalog: { clients: number; projects: number; matched: number; rejected: number };
  pushed: { accepted: number; rewritten: number; rejected: { id: string; reason: RejectReason }[]; keptDirty: number };
  /** Entries held back because their project isn't on the server. */
  blocked: number;
  pulled: { applied: number; skipped: number };
  /** Things the user should hear about, e.g. a timer that was ended because another one started later. */
  notes: string[];
};

const chunks = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

/**
 * One full sync, in this order: upload clients and projects (the server may match or renumber them), push entries,
 * then pull everything new. Pull comes last so that what the server decided about our own changes is applied first.
 * Throws a `TrackError` for anything the user can act on, and `SyncBusyError` if another sync is running.
 */
export async function syncNow(options: {
  transport: Transport;
  pageSize?: number;
  now?: () => Date;
}): Promise<SyncSummary> {
  const { transport, pageSize = 500 } = options;
  const clock = options.now ?? (() => new Date());
  if (!acquireLock(clock())) throw new SyncBusyError();
  try {
    const me = await transport.me();
    const verdict = checkProtocol(PROTOCOL_VERSION, me.protocol);
    if (verdict === "client_too_old") throw new TrackError("This server is newer than your track. Update track.");
    if (verdict === "server_too_old") throw new TrackError("Your track is newer than this server. Update the server.");
    const linked = getMeta(KEYS.server);
    if (linked && linked !== me.serverId)
      throw new TrackError(
        "This database is linked to a different server. Run `track logout --reset` to link it to this one.",
      );
    if (!linked) setMeta(KEYS.server, me.serverId);
    // A database belongs to one person on one server: pushing it as someone else would put their time under another name.
    const linkedUser = getMeta(KEYS.user);
    if (linkedUser && linkedUser !== me.userId)
      throw new TrackError(
        "This database is linked to a different account. Run `track logout --reset` before logging in as someone else.",
      );
    setMeta(KEYS.user, me.userId);
    if (me.permissions)
      setMeta(
        KEYS.scope,
        JSON.stringify({
          role: me.role ?? null,
          permissions: me.permissions,
          projects: me.projects ?? null,
          led: me.led ?? [],
          clients: me.clients ?? [],
          ledClients: me.ledClients ?? [],
        } satisfies LinkScope),
      );
    else deleteMeta(KEYS.scope);

    const summary: SyncSummary = {
      catalog: { clients: 0, projects: 0, matched: 0, rejected: 0 },
      pushed: { accepted: 0, rewritten: 0, rejected: [], keptDirty: 0 },
      blocked: 0,
      pulled: { applied: 0, skipped: 0 },
      notes: [],
    };
    const db = getDb();

    const beat = () => setMeta(KEYS.lock, clock().toISOString()); // proves this sync is alive, so it isn't taken for a crashed one

    // 1. Clients, then projects (read afresh, their client ids may have just changed). The server's answer replaces
    // a local row only if the row wasn't edited meanwhile; ids are always rewritten, an edit is just pushed again.
    for (const batch of chunks(db.select().from(clients).where(isNull(clients.serverSeq)).all(), MAX_CATALOG_ROWS)) {
      beat();
      const answer = await transport.catalog({ clients: batch, projects: [] });
      db.transaction((tx) => {
        for (const { localId, row } of answer.clients) {
          const sent = batch.find((c) => c.id === localId);
          const local = tx.select().from(clients).where(eq(clients.id, localId)).get();
          rekey(clients, localId, row.id, tx);
          if (!local || local.updatedAt === sent?.updatedAt) putRow(clients, row, tx);
          if (localId !== row.id) summary.catalog.matched++;
        }
      });
      summary.catalog.clients += batch.length;
      summary.catalog.rejected += answer.rejected?.length ?? 0;
    }
    for (const batch of chunks(db.select().from(projects).where(isNull(projects.serverSeq)).all(), MAX_CATALOG_ROWS)) {
      beat();
      const answer = await transport.catalog({ clients: [], projects: batch });
      db.transaction((tx) => {
        // The server may renumber several of our projects into each other's old numbers: park them all first.
        parkNumbers(
          answer.projects.map((a) => a.localId),
          tx,
        );
        for (const { localId, row } of answer.projects) {
          const sent = batch.find((p) => p.id === localId);
          const local = tx.select().from(projects).where(eq(projects.id, localId)).get();
          rekey(projects, localId, row.id, tx);
          if (!local || local.updatedAt === sent?.updatedAt) putRow(projects, row, tx);
          else setNumber(row.id, row.number, tx); // edited meanwhile: keep the edit, take the server's number
          if (localId !== row.id) summary.catalog.matched++;
        }
      });
      summary.catalog.projects += batch.length;
      summary.catalog.rejected += answer.rejected?.length ?? 0;
    }

    // 2. Entries. Those on a project the server doesn't have are held back, not sent to fail.
    const plan = planPush({
      entries: db.select().from(entries).where(isNull(entries.serverSeq)).all(),
      projects: db.select({ id: projects.id, serverSeq: projects.serverSeq }).from(projects).all(),
    });
    summary.blocked = plan.blocked.length;
    for (const batch of plan.batches) {
      beat();
      const { results } = await transport.push(batch);
      db.transaction((tx) => {
        for (const result of results) {
          const sent = batch.find((e) => e.id === result.id) as EntryRow;
          const local = tx.select().from(entries).where(eq(entries.id, result.id)).get();
          const applied = applyPushResult({ local, sent, result });
          if (applied.action === "rejected") summary.pushed.rejected.push({ id: result.id, reason: applied.reason });
          else if (applied.action === "keep_dirty") summary.pushed.keptDirty++;
          else {
            putRow(entries, applied.row, tx);
            if (result.status === "rewritten") {
              summary.pushed.rewritten++;
              if (result.notes.includes("ended_by_newer_timer"))
                summary.notes.push(
                  "The timer you pushed was ended because another one had started later on another device.",
                );
            } else summary.pushed.accepted++;
          }
        }
      });
    }

    // 3. Pull until caught up, remembering the cursor after every page. A page ends wherever the server's numbering
    // happens to, so an entry can arrive before its project (the project was edited later and got a higher number):
    // foreign keys are not enforced while pulling, and checked once everything has arrived.
    db.run(sql`PRAGMA foreign_keys = OFF`);
    try {
      let since = Number(getMeta(KEYS.since) ?? 0);
      for (;;) {
        beat();
        const page = await transport.pull(since, pageSize);
        const applied = applyPulled(page.changes, clock().toISOString());
        summary.pulled.applied += applied.applied;
        summary.pulled.skipped += applied.skipped;
        if (applied.endedRunning)
          summary.notes.push("Your running timer was ended here because you started a later one on another device.");
        if (!page.hasMore) {
          const orphans = db.all(sql`PRAGMA foreign_key_check`);
          if (orphans.length)
            throw new TrackError(
              "The server's data is inconsistent (something refers to a missing project). Try again.",
            );
        }
        if (page.nextSince > since) {
          since = page.nextSince;
          setMeta(KEYS.since, String(since));
        }
        if (!page.hasMore) break;
        if (page.changes.length === 0) throw new TrackError("The server keeps saying there is more but sends nothing.");
      }
    } finally {
      db.run(sql`PRAGMA foreign_keys = ON`);
    }

    setMeta(KEYS.last, clock().toISOString());
    clearAuthFailed(); // it went through, so the login works
    return summary;
  } finally {
    deleteMeta(KEYS.lock);
  }
}
