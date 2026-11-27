import { clients, type Db, entries, getDb, projects, syncSeq } from "@track/db";
import { eq, inArray, isNull, or, type SQL, sql } from "drizzle-orm";
import type { Actor } from "./actor";
import { state } from "./state";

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
export type SyncRole =
  | { kind: "client" }
  /** `userId` is null on a server that has no owner yet (nobody can write until it has). */
  | { kind: "server"; userId: string | null; orgId: string | null };

/** A sync server calls this once at startup. A process is one or the other, never both. */
export function useSyncRole(next: SyncRole) {
  state.role = next;
}
export const syncRole = (): SyncRole => state.role;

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

/**
 * The time of a write to a row last written at `previous`: now, but always strictly later than before. Times have
 * millisecond resolution, so without this two writes in the same millisecond would look like no change at all, and
 * "was this row edited while it was being synced?" couldn't be answered.
 */
const stampAfter = (previous?: string): string => {
  const t = now();
  return previous !== undefined && previous >= t ? new Date(Date.parse(previous) + 1).toISOString() : t;
};

/** What every local write adds: the time, and the number (a server) or "dirty" (a client). */
const stampOf = (db: Db, previous?: string) => ({
  updatedAt: stampAfter(previous),
  serverSeq: state.role.kind === "server" ? nextSeq(db) : null,
});

/**
 * Inserts a row. On a server it is stamped with the acting account (`who`, when it has one) and otherwise with the
 * server's own user and organization (token mode, the local actor).
 */
export function insertRow<T extends SyncedTable>(table: T, values: Insert<T>, db: Db = getDb(), who?: Actor): Row<T> {
  const account = who && who.userId !== null ? { orgId: who.orgId, userId: who.userId } : undefined;
  const roleOwner =
    state.role.kind === "server"
      ? { orgId: state.role.orgId, userId: state.role.userId }
      : { orgId: undefined, userId: undefined };
  const stamp = account ?? roleOwner;
  const owner = {
    ...(stamp.orgId !== undefined ? { orgId: stamp.orgId } : {}),
    ...(table === entries && stamp.userId !== undefined ? { userId: stamp.userId } : {}),
  };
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
  const t = asEntries(table);
  const previous = db.select({ at: t.updatedAt }).from(t).where(eq(t.id, id)).get()?.at;
  return db
    .update(t)
    .set({ ...set, ...stampOf(db, previous) } as Partial<Insert<typeof entries>>)
    .where(eq(t.id, id))
    .returning()
    .get() as Row<T>;
}

/** Updates every row matching `where`, e.g. all entries of a project. Each row is written (and numbered) on its own. */
export function updateWhere<T extends SyncedTable>(table: T, where: SQL, set: Partial<Insert<T>>, db: Db = getDb()) {
  const t = asEntries(table);
  for (const { id } of db.select({ id: t.id }).from(t).where(where).all()) updateRow(table, id, set, db);
}

/**
 * Sends a row to devices again without editing it: a new number (a pull cursor that is past it will fetch it) and the
 * same `updated_at`, so an offline edit made on a device before this still counts as newer. Server role only.
 */
export function renumber(table: SyncedTable, where: SQL, db: Db = getDb()) {
  if (state.role.kind !== "server") return;
  const t = asEntries(table);
  for (const { id } of db.select({ id: t.id }).from(t).where(where).all())
    db.update(t)
      .set({ serverSeq: nextSeq(db), updatedAt: sql`${t.updatedAt}` })
      .where(eq(t.id, id))
      .run();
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
  const values = (state.role.kind === "server" ? { ...row, serverSeq: nextSeq(db) } : row) as Insert<typeof entries>;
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
  if (state.role.kind !== "server") return 0;
  const owner = state.role;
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

/**
 * Rows that belong to no organization yet (a server's data from before it had one) join `orgId`. Each is renumbered,
 * so devices pull them again under it. Idempotent; returns how many rows changed. Server role only.
 */
export function adoptOrganization(orgId: string, db: Db = getDb()): number {
  if (state.role.kind !== "server") return 0;
  let adopted = 0;
  db.transaction((tx) => {
    for (const table of [clients, projects, entries] as const) {
      const t = asEntries(table);
      const where = isNull(t.orgId);
      adopted += tx.select({ id: t.id }).from(t).where(where).all().length;
      updateWhere(table, where, { orgId }, tx);
    }
  });
  return adopted;
}

/**
 * Gives a client or project another id (the server matched it to one it already has, or it was renamed there) and
 * repoints everything that referenced it: a client's projects, a project's entries and directory links. If a row with
 * the new id exists already, the old row is merged into it and removed instead. Not an edit: no time, no number.
 */
export function rekey(table: typeof clients | typeof projects, from: string, to: string, db: Db = getDb()) {
  if (from === to) return;
  db.run(sql`PRAGMA defer_foreign_keys = ON`);
  if (table === clients) {
    const target = db.select({ id: clients.id }).from(clients).where(eq(clients.id, to)).get();
    db.run(sql`UPDATE projects SET client_id = ${to} WHERE client_id = ${from}`);
    db.run(
      target ? sql`DELETE FROM clients WHERE id = ${from}` : sql`UPDATE clients SET id = ${to} WHERE id = ${from}`,
    );
    return;
  }
  const target = db.select({ id: projects.id }).from(projects).where(eq(projects.id, to)).get();
  db.run(sql`UPDATE entries SET project_id = ${to} WHERE project_id = ${from}`);
  db.run(sql`UPDATE OR IGNORE project_paths SET project_id = ${to} WHERE project_id = ${from}`);
  db.run(sql`DELETE FROM project_paths WHERE project_id = ${from}`); // links the target already had
  db.run(
    target ? sql`DELETE FROM projects WHERE id = ${from}` : sql`UPDATE projects SET id = ${to} WHERE id = ${from}`,
  );
}

/**
 * Every row needs pushing again (a client moving to another server): no number, and no owner either, since the new
 * server has its own user and organization. Not an edit: times stay as they are.
 */
export function markAllDirty(db: Db = getDb()) {
  for (const table of [clients, projects, entries] as const) {
    const t = asEntries(table);
    db.update(t)
      .set({
        serverSeq: null,
        orgId: null,
        ...(table === entries ? { userId: null } : {}),
        updatedAt: sql`${t.updatedAt}`,
      })
      .run();
  }
}

/**
 * Moves projects to numbers no project has (negative, one each), so a set of renumberings can be applied one row at
 * a time without two of them briefly sharing a number. Not an edit. Call `setNumber` or `putRow` for each afterwards.
 */
export function parkNumbers(ids: string[], db: Db = getDb()) {
  ids.forEach((id, i) => {
    db.update(projects)
      .set({ number: -(i + 1), updatedAt: sql`${projects.updatedAt}` })
      .where(eq(projects.id, id))
      .run();
  });
}

/** A project's number as the server assigned it, without making it an edit (it stays as dirty as it was). */
export function setNumber(id: string, number: number, db: Db = getDb()) {
  db.update(projects)
    .set({ number, updatedAt: sql`${projects.updatedAt}` })
    .where(eq(projects.id, id))
    .run();
}

/**
 * The first account on a server takes over what the server already had: entries of no user, or of the user name the
 * server was set up with, now belong to `owner`. Each is renumbered, so devices pull them again under the new owner.
 * Returns how many entries changed hands. Server role only.
 */
export function adoptEntries(owner: string, formerOwners: (string | null)[], db: Db = getDb()): number {
  if (state.role.kind !== "server") return 0;
  const named = formerOwners.filter((id): id is string => id !== null && id !== owner);
  const mine = [
    ...(formerOwners.includes(null) ? [isNull(entries.userId)] : []),
    ...(named.length ? [inArray(entries.userId, named)] : []),
  ];
  if (!mine.length) return 0;
  const where = or(...mine) as SQL;
  const before = db.select({ id: entries.id }).from(entries).where(where).all().length;
  updateWhere(entries, where, { userId: owner }, db);
  return before;
}
