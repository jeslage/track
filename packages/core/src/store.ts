import { type clients, type Db, type entries, getDb, type projects } from "@track/db";
import { eq, type SQL } from "drizzle-orm";

/**
 * The one place that writes to the synced tables (clients, projects, entries); a test keeps it that way. Every write
 * stamps `updated_at` explicitly. Team sync will add `server_seq`, `org_id` and `user_id` here, once, instead of at
 * each of the call sites. `project_paths` is device-local, never synced, and is written directly.
 *
 * `db` defaults to the shared connection; pass the `tx` of a `getDb().transaction(...)` to join it.
 */
type SyncedTable = typeof clients | typeof projects | typeof entries;
type Insert<T extends SyncedTable> = T["$inferInsert"];
type Row<T extends SyncedTable> = T["$inferSelect"];

const now = () => new Date().toISOString();

// Drizzle can't express one generic call over three tables, so each helper casts once, here.
const asEntries = (table: SyncedTable) => table as typeof entries;

export function insertRow<T extends SyncedTable>(table: T, values: Insert<T>, db: Db = getDb()): Row<T> {
  return db
    .insert(asEntries(table))
    .values({ ...values, updatedAt: now() } as Insert<typeof entries>)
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
    .set({ ...set, updatedAt: now() } as Partial<Insert<typeof entries>>)
    .where(eq(asEntries(table).id, id))
    .returning()
    .get() as Row<T>;
}

/** Updates every row matching `where`, e.g. all entries of a project. */
export function updateWhere<T extends SyncedTable>(table: T, where: SQL, set: Partial<Insert<T>>, db: Db = getDb()) {
  db.update(asEntries(table))
    .set({ ...set, updatedAt: now() } as Partial<Insert<typeof entries>>)
    .where(where)
    .run();
}

/** Soft delete: sets `deleted_at` (also the tombstone that sync sends). */
export function softDelete(table: SyncedTable, id: string, at: string = now(), db: Db = getDb()) {
  updateRow(table, id, { deletedAt: at }, db);
}
