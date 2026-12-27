/**
 * Registers the SQLite driver of the runtime this code runs on: bun:sqlite under Bun, better-sqlite3 elsewhere (Node,
 * Electron). Both are imported lazily so the other one is never loaded.
 */
export async function useAvailableSqlite() {
  if (typeof (globalThis as { Bun?: unknown }).Bun !== "undefined") (await import("./bun")).useBunSqlite();
  else (await import("./node")).useNodeSqlite();
}
