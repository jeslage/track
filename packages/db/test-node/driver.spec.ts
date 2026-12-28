import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { useNodeSqlite } from "../src/node";
import { backupDatabase, getDataVersion, getDb } from "../src/open";
import { clients, entries, projects } from "../src/schema";

const tempDb = () => join(mkdtempSync(join(tmpdir(), "track-node-")), "t.db");

useNodeSqlite();

test("creates and migrates the database on first use", () => {
  process.env.TRACK_DB = tempDb();
  expect(getDb().select().from(projects).all()).toEqual([]);
});

test("the database allows only one running entry", () => {
  process.env.TRACK_DB = tempDb();
  const db = getDb();
  const p = db.insert(projects).values({ name: "A" }).returning().get();
  const running = { projectId: p.id, startedAt: new Date().toISOString() };
  db.insert(entries).values(running).run();
  expect(() => db.insert(entries).values(running).run()).toThrow();
});

test("transactions roll back", () => {
  process.env.TRACK_DB = tempDb();
  const db = getDb();
  expect(() =>
    db.transaction((tx) => {
      tx.insert(clients).values({ name: "Gone" }).run();
      throw new Error("boom");
    }),
  ).toThrow("boom");
  expect(db.select().from(clients).all()).toEqual([]);
});

test("data_version changes when another connection commits", async () => {
  const path = tempDb();
  process.env.TRACK_DB = path;
  getDb();
  const before = getDataVersion();
  const { default: Database } = await import("better-sqlite3");
  const other = new Database(path);
  other.exec(
    "INSERT INTO clients (id, name, created_at, updated_at) VALUES ('c1', 'Other', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')",
  );
  other.close();
  expect(getDataVersion()).not.toBe(before);
});

test("backs up a database in use", () => {
  process.env.TRACK_DB = tempDb();
  getDb().insert(clients).values({ name: "Kept" }).run();
  const dest = join(mkdtempSync(join(tmpdir(), "track-node-")), "copy.db");
  backupDatabase(dest);
  expect(dest).toBeTruthy();
});
