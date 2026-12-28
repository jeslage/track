#!/usr/bin/env bun
// Makes a consistent copy of the server's database while it runs, and deletes the oldest copies beyond a limit.
// Run it where the server runs (in the container: `bun /app/packages/server/src/backup.ts`), from cron or a scheduled job:
//   bun packages/server/src/backup.ts [--dir <folder>] [--keep <n>]
// The folder is --dir, else $TRACK_BACKUP_DIR, else `backups` next to the database. --keep is how many copies stay
// (default 14; 0 keeps everything). Copies are named track-YYYYMMDD-HHMMSS.db (UTC) and are plain SQLite files:
// to restore one, stop the server, put it at the database path (delete track.db-wal and track.db-shm) and start again.
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { backupDatabase, dbPath } from "@track/db";
import { useAvailableSqlite } from "@track/db/auto";

const NAME = /^track-\d{8}-\d{6}\.db$/;

/** `track-20261201-031500.db` for an instant. */
export function backupName(now: Date): string {
  const p = now
    .toISOString()
    .replace(/\.\d+Z$/, "")
    .replace(/[-:]/g, "")
    .replace("T", "-");
  return `track-${p}.db`;
}

/** Copies the database into `dir`, then removes all but the newest `keep` copies. Returns the new file and what it removed. */
export function runBackup(opts: { dir: string; keep: number; now?: Date }): { file: string; removed: string[] } {
  if (!Number.isInteger(opts.keep) || opts.keep < 0) throw new Error("--keep must be a whole number, 0 or more");
  if (!existsSync(opts.dir)) mkdirSync(opts.dir, { recursive: true });
  const file = join(opts.dir, backupName(opts.now ?? new Date()));
  backupDatabase(file);
  const removed: string[] = [];
  if (opts.keep > 0) {
    // Names sort by time. Only files we made are touched, never anything else in the folder.
    const copies = readdirSync(opts.dir)
      .filter((n) => NAME.test(n))
      .sort();
    for (const name of copies.slice(0, Math.max(0, copies.length - opts.keep))) {
      rmSync(join(opts.dir, name));
      removed.push(name);
    }
  }
  return { file, removed };
}

function option(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    await useAvailableSqlite();
    const dir = option("--dir") ?? (process.env.TRACK_BACKUP_DIR || join(dirname(dbPath()), "backups"));
    const keep = Number(option("--keep") ?? 14);
    const { file, removed } = runBackup({ dir, keep });
    console.log(`Backup written to ${file}`);
    if (removed.length) console.log(`Removed ${removed.length} old ${removed.length === 1 ? "copy" : "copies"}.`);
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  }
}
