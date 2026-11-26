import { clients, type Db, entries, getDb, projects, syncSeq } from "@track/db";
import { eq, isNull, type SQL, sql } from "drizzle-orm";

/**
 * The one place that writes to the synced tables (clients, projects, entries); a test keeps it that way. Every write
 * stamps `updated_at` explicitly, and takes part in team sync (docs/plans/team-sync.md):
 * - On a **client** (the default: CLI, local dashboard) a local write sets `server_seq` to NULL, which is what marks
 *   the row dirty, i.e. in need of pushing.
 * - On a **server** (`useSyncRole`) every write is numbered with the next `sync_seq`, in the same transaction, and
 *   new rows get the server's org and user. Each row gets its own number, so a pull cursor never splits a group.
 *
 * `project_paths` is device-local, never synced, and is written directly. `db` defaults to the shared connection;
 * pass the `tx` of a `getDb().transaction(...)` to join it.
 */
type SyncedTable = typeof clients | typeof projects | typeof entries;
type Insert<T extends SyncedTable> = T["$inferInsert"];
type Row<T extends SyncedTable> = T["$inferSelect"];

/** Whether this process owns the numbering (a server) or only follows it (a client). */
export type SyncRole = { kind: "client" } | { kind: "server"; userId: string; orgId: string | null };

let role: SyncRole = { kind: "client" };

/** A sync server calls this once at startup. A process is one or the other, never both. */
export function useSyncRole(next: SyncRole) {
  role = next;
}
export const syncRole = (): SyncRole => role;

const now = () => new Date().toISOString();

// Drizzle can't express one generic call over three tables, so each helper casts once, here.
const asEntries = (table: SyncedTable) => table as typeof entries;

/** The next change number. Call inside the transaction of the write it numbers. */
function nextSeq(db: Db): number {
  const bumped = db
    .update(syncSeq)
    .set({ value: sql`${syncSeq.value} + 1` })
    .where(eq(syncSeq.id, 1))
    .returning({ value: syncSeq.value })
    .get();
  if (!bumped) throw new Error("sync_seq is missing. Run the migrations.");
  return bumped.value;
}

/** What every local write adds: the time, and the number (a server) or "dirty" (a client). */
const stampOf = (db: Db) => ({ updatedAt: now(), serverSeq: role.kind === "server" ? nextSeq(db) : null });

export function insertRow<T extends SyncedTable>(table: T, values: Insert<T>, db: Db = getDb()): Row<T> {
  const owner =
    role.kind === "server" ? { orgId: role.orgId, ...(table === entries ? { userId: role.userId } : {}) } : {};
  return db
    .insert(asEntries(table))
    .values({ ...owner, ...values, ...stampOf(db) } as Insert<typeof entries>)
    .returning()
    .get() as Row<T>;
}

export function updateRow<T extends SyncedTable>(
  table: T,
  id: string,
  set: Partial<Insert<T>>,
  db: Db = getDb(),
): Row<T> {
  return db
    .update(asEntries(table))
    .set({ ...set, ...stampOf(db) } as Partial<Insert<typeof entries>>)
    .where(eq(asEntries(table).id, id))
    .returning()
    .get() as Row<T>;
}

/** Updates every row matching `where`, e.g. all entries of a project. */
export function updateWhere<T extends SyncedTable>(table: T, where: SQL, set: Partial<Insert<T>>, db: Db = getDb()) {
  if (role.kind === "client") {
    db.update(asEntries(table))
      .set({ ...set, ...stampOf(db) } as Partial<Insert<typeof entries>>)
      .where(where)
      .run();
    return;
  }
  // A server numbers every row on its own.
  const ids = db
    .select({ id: asEntries(table).id })
    .from(asEntries(table))
    .where(where)
    .all();
  for (const { id } of ids) updateRow(table, id, set, db);
}

/** Soft delete: sets `deleted_at` (also the tombstone that sync sends). */
export function softDelete(table: SyncedTable, id: string, at: string = now(), db: Db = getDb()) {
  updateRow(table, id, { deletedAt: at }, db);
}

/**
 * Stores a row exactly as given (sync: a row from the server, or one the server decided on), inserting or replacing
 * by id. A client keeps the `server_seq` it was given; a server numbers it. Foreign keys are not checked until the
 * surrounding transaction commits, so a batch may arrive in any order.
 */
export function putRow<T extends SyncedTable>(table: T, row: Row<T>, db: Db = getDb()): Row<T> {
  db.run(sql`PRAGMA defer_foreign_keys = ON`);
  const values = (role.kind === "server" ? { ...row, serverSeq: nextSeq(db) } : row) as Insert<typeof entries>;
  const { id: _id, ...changes } = values;
  return db
    .insert(asEntries(table))
    .values(values)
    .onConflictDoUpdate({ target: asEntries(table).id, set: changes })
    .returning()
    .get() as Row<T>;
}

/**
 * Turns a database that was used locally into a server's: every row that has no number yet is numbered (clients,
 * then projects, then entries, oldest first) and given the server's org and user. Idempotent; returns the count.
 */
export function claimLocalRows(db: Db = getDb()): number {
  if (role.kind !== "server") return 0;
  const owner = role;
  let claimed = 0;
  db.transaction((tx) => {
    for (const table of [clients, projects, entries] as const) {
      const t = asEntries(table);
      const rows = tx.select().from(t).where(isNull(t.serverSeq)).orderBy(t.createdAt, t.id).all();
      for (const row of rows) {
        tx.update(t)
          .set({
            serverSeq: nextSeq(tx),
            orgId: row.orgId ?? owner.orgId,
            ...(table === entries ? { userId: row.userId ?? owner.userId } : {}),
            updatedAt: row.updatedAt, // claiming is not an edit
          })
          .where(eq(t.id, row.id))
          .run();
        claimed++;
      }
    }
  });
  return claimed;
}
