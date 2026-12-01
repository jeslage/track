import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "track-backup-"));
const live = join(dir, "live.db");
process.env.TRACK_DB = live;
const script = join(import.meta.dir, "../src/backup.ts");

const { useBunSqlite } = await import("@track/db/bun");
const { getDb, clients } = await import("@track/db");
const core = await import("@track/core");
const { backupName, runBackup } = await import("../src/backup");
useBunSqlite();
getDb();
afterAll(() => {
  process.env.TRACK_DB = live;
  rmSync(dir, { recursive: true, force: true });
});

core.createClient({ name: "Acme" });

test("names sort by time and are in UTC", () => {
  expect(backupName(new Date("2026-12-01T03:15:09.123Z"))).toBe("track-20261201-031509.db");
  expect(backupName(new Date("2026-12-01T03:15:09Z")) < backupName(new Date("2026-12-01T03:15:10Z"))).toBe(true);
});

test("a backup is a complete copy that opens as a database with the same data", () => {
  const out = join(dir, "copies");
  const { file, removed } = runBackup({ dir: out, keep: 14, now: new Date("2026-12-01T03:00:00Z") });
  expect(removed).toEqual([]);
  expect(readFileSync(file).subarray(0, 15).toString()).toBe("SQLite format 3");

  process.env.TRACK_DB = file;
  expect(
    getDb()
      .select()
      .from(clients)
      .all()
      .map((c) => c.name),
  ).toEqual(["Acme"]);
  process.env.TRACK_DB = live;
});

test("the oldest copies beyond --keep are removed, and nothing else in the folder", () => {
  const out = join(dir, "rotate");
  writeFileSync(join(dir, "notes.txt"), "x");
  for (const day of ["01", "02", "03", "04"]) {
    runBackup({ dir: out, keep: 0, now: new Date(`2026-11-${day}T03:00:00Z`) });
  }
  writeFileSync(join(out, "README.txt"), "mine");
  const { removed } = runBackup({ dir: out, keep: 3, now: new Date("2026-11-05T03:00:00Z") });
  expect(removed).toEqual(["track-20261101-030000.db", "track-20261102-030000.db"]);
  expect(readdirSync(out).sort()).toEqual([
    "README.txt",
    "track-20261103-030000.db",
    "track-20261104-030000.db",
    "track-20261105-030000.db",
  ]);
});

test("it refuses to overwrite a copy and a bad --keep", () => {
  const out = join(dir, "twice");
  const now = new Date("2026-12-02T03:00:00Z");
  runBackup({ dir: out, keep: 5, now });
  expect(() => runBackup({ dir: out, keep: 5, now })).toThrow("already exists");
  expect(() => runBackup({ dir: out, keep: -1 })).toThrow("--keep");
  expect(() => runBackup({ dir: out, keep: 1.5 })).toThrow("--keep");
});

test("as a command, it writes to --dir and says where", async () => {
  const out = join(dir, "cli");
  const proc = Bun.spawn(["bun", script, "--dir", out, "--keep", "2"], {
    env: { ...process.env, TRACK_DB: live },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [text, code] = await Promise.all([new Response(proc.stdout).text(), proc.exited]);
  expect(code).toBe(0);
  expect(text).toContain("Backup written to");
  expect(existsSync(out) && readdirSync(out).length).toBe(1);
});
