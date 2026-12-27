import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { useDatabase } from "./open";
import * as schema from "./schema";

/** Use better-sqlite3 as the driver (Node, Electron). Only `@track/db/node` may import it. */
export function useNodeSqlite() {
  useDatabase((path) => {
    const sqlite = new Database(path);
    sqlite.pragma("journal_mode = WAL");
    sqlite.pragma("foreign_keys = ON");
    // Several processes share the file (the CLI, a background sync, the app): wait for a lock instead of failing.
    sqlite.pragma("busy_timeout = 5000");
    return {
      db: drizzle(sqlite, { schema }),
      raw: {
        run: (sql) => {
          sqlite.exec(sql);
        },
        userVersion: () => sqlite.pragma("user_version", { simple: true }) as number,
        dataVersion: () => sqlite.pragma("data_version", { simple: true }) as number,
        transaction: (fn) => sqlite.transaction(fn)(),
      },
    };
  });
}
