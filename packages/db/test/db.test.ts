import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getDb } from "../src/open";
import { entries, projects } from "../src/schema";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");

test("creates and migrates the database on first use", () => {
  const db = getDb();
  expect(db.select().from(projects).all()).toEqual([]);
});

test("the database allows only one running entry", () => {
  const db = getDb();
  const p = db.insert(projects).values({ name: "A" }).returning().get();
  const running = { projectId: p.id, startedAt: new Date().toISOString() };
  db.insert(entries).values(running).run();
  expect(() => db.insert(entries).values(running).run()).toThrow();
});

test("migrating a v1 database numbers projects per client and gives clients codes", async () => {
  const { Database } = await import("bun:sqlite");
  const { migrations } = await import("../src/migrations.generated");
  const path = join(mkdtempSync(join(tmpdir(), "track-")), "legacy.db");
  const old = new Database(path, { create: true });
  for (const s of migrations[0]!.statements) old.run(s);
  old.run("PRAGMA user_version = 1");
  const ts = (n: number) => `2026-01-0${n}T00:00:00Z`;
  old.run(`INSERT INTO clients (id, name, code, created_at, updated_at) VALUES
    ('c1', 'Mayer', NULL, '${ts(1)}', '${ts(1)}'), ('c2', 'Maxwell', NULL, '${ts(2)}', '${ts(2)}'), ('c3', 'Acme', 'ACME', '${ts(3)}', '${ts(3)}')`);
  old.run(`INSERT INTO projects (id, client_id, name, created_at, updated_at) VALUES
    ('p1', 'c1', 'A', '${ts(1)}', '${ts(1)}'), ('p2', 'c1', 'B', '${ts(2)}', '${ts(2)}'),
    ('p3', 'c3', 'C', '${ts(3)}', '${ts(3)}'), ('p4', NULL, 'D', '${ts(4)}', '${ts(4)}')`);
  old.close();

  process.env.TRACK_DB = path;
  const db = getDb();
  const { clients } = await import("../src/schema");
  expect(
    db
      .select()
      .from(clients)
      .orderBy(clients.id)
      .all()
      .map((c) => c.code),
  ).toEqual(["MA", "MA2", "ACME"]);
  expect(
    db
      .select()
      .from(projects)
      .orderBy(projects.id)
      .all()
      .map((p) => p.number),
  ).toEqual([1, 2, 1, 1]);
});

test("getDataVersion changes when another connection commits", async () => {
  const { Database } = await import("bun:sqlite");
  const path = join(mkdtempSync(join(tmpdir(), "track-")), "v.db");
  process.env.TRACK_DB = path;
  const { getDataVersion } = await import("../src/open");
  getDb();
  const before = getDataVersion();
  expect(getDataVersion()).toBe(before);
  const other = new Database(path);
  other.run("INSERT INTO projects (id, name, created_at, updated_at) VALUES ('x', 'X', 't', 't')");
  other.close();
  expect(getDataVersion()).not.toBe(before);
});
