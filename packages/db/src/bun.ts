import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { useDatabase } from "./open";
import * as schema from "./schema";

/** Use bun:sqlite as the driver (Bun only). */
export function useBunSqlite() {
  useDatabase((path) => {
    const sqlite = new Database(path, { create: true });
    sqlite.run("PRAGMA journal_mode = WAL");
    sqlite.run("PRAGMA foreign_keys = ON");
    // Several processes share the file (the CLI, a background sync, the dashboard): wait for a lock instead of failing.
    sqlite.run("PRAGMA busy_timeout = 5000");
    return {
      db: drizzle(sqlite, { schema }),
      raw: {
        run: (sql) => sqlite.run(sql),
        userVersion: () => (sqlite.query("PRAGMA user_version").get() as { user_version: number }).user_version,
        dataVersion: () => (sqlite.query("PRAGMA data_version").get() as { data_version: number }).data_version,
        transaction: (fn) => sqlite.transaction(fn)(),
      },
    };
  });
}
