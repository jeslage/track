import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import { migrations } from "./migrations.generated";
import { dbPath } from "./paths";
import type * as schema from "./schema";

/** A synchronous drizzle database; bun:sqlite and better-sqlite3 both fit. */
// biome-ignore lint/suspicious/noExplicitAny: the run-result type differs per driver
export type Db = BaseSQLiteDatabase<"sync", any, typeof schema>;

/** What the migration runner needs from the underlying SQLite connection. */
export type RawSqlite = {
  run(sql: string): void;
  userVersion(): number;
  /** `PRAGMA data_version`: changes whenever another connection commits. */
  dataVersion(): number;
  transaction(fn: () => void): void;
};

export type Opener = (path: string) => { db: Db; raw: RawSqlite };

let opener: Opener | undefined;

/** Registers the SQLite driver. Call once at startup, e.g. `useBunSqlite()` from `@track/db/bun`. */
export function useDatabase(open: Opener) {
  opener = open;
  cached = undefined;
}

/** Applies pending migrations in order (tracked in PRAGMA user_version), with a backup copy first. */
function migrate(raw: RawSqlite, path: string) {
  const current = raw.userVersion();
  const pending = migrations.slice(current);
  if (!pending.length) return;
  if (current > 0) {
    raw.run("PRAGMA wal_checkpoint(TRUNCATE)");
    copyFileSync(path, `${path}.bak-v${current}`);
  }
  pending.forEach((m, i) => {
    raw.transaction(() => {
      for (const statement of m.statements) raw.run(statement);
      raw.run(`PRAGMA user_version = ${current + i + 1}`);
    });
  });
}

let cached: { path: string; db: Db; raw: RawSqlite } | undefined;

/** The local database (created and migrated on first use). */
export function getDb(): Db {
  if (!opener) throw new Error("No SQLite driver registered. Call useBunSqlite() (or useDatabase) at startup.");
  const path = dbPath();
  if (cached?.path === path) return cached.db;
  if (!existsSync(dirname(path))) mkdirSync(dirname(path), { recursive: true });
  const { db, raw } = opener(path);
  migrate(raw, path);
  cached = { path, db, raw };
  return db;
}

/**
 * Writes a consistent, compacted copy of the database to `dest` while it is in use (`VACUUM INTO`, which also folds in
 * the WAL file). `dest` must not exist yet. Copying the file by hand is not safe in WAL mode.
 */
export function backupDatabase(dest: string) {
  getDb();
  if (!cached) throw new Error("database not open");
  if (existsSync(dest)) throw new Error(`${dest} already exists`);
  cached.raw.run(`VACUUM INTO '${dest.replaceAll("'", "''")}'`);
}

/**
 * A number that changes whenever another connection (e.g. the CLI) commits to the database.
 * Commits made through this connection do not change it. Poll it to detect external writes.
 */
export function getDataVersion(): number {
  getDb();
  if (!cached) throw new Error("database not open");
  return cached.raw.dataVersion();
}
