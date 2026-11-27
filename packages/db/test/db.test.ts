import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { getDb } from "../src/open";
import { clients, entries, projects } from "../src/schema";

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

const tempDb = () => join(mkdtempSync(join(tmpdir(), "track-")), "t.db");

test("migrating a v3 database keeps its rows, leaves the new sync columns empty and seeds the change counter", async () => {
  const { Database } = await import("bun:sqlite");
  const { existsSync } = await import("node:fs");
  const { migrations } = await import("../src/migrations.generated");
  const { syncSeq } = await import("../src/schema");
  const path = tempDb();
  const old = new Database(path, { create: true });
  for (const m of migrations.slice(0, 3)) for (const s of m.statements) old.run(s);
  old.run("PRAGMA user_version = 3");
  const ts = "2026-01-01T00:00:00Z";
  old.run(`INSERT INTO clients (id, name, code, created_at, updated_at) VALUES ('c1', 'Acme', 'AC', '${ts}', '${ts}')`);
  old.run(
    `INSERT INTO projects (id, client_id, name, number, created_at, updated_at) VALUES ('p1', 'c1', 'Site', 1, '${ts}', '${ts}')`,
  );
  old.run(
    `INSERT INTO entries (id, project_id, started_at, created_at, updated_at) VALUES ('e1', 'p1', '${ts}', '${ts}', '${ts}')`,
  );
  old.close();

  process.env.TRACK_DB = path;
  const db = getDb();
  expect(existsSync(`${path}.bak-v3`)).toBe(true); // the backup copy is made before migrating

  const [client] = db.select().from(clients).all();
  const [project] = db.select().from(projects).all();
  const [entry] = db.select().from(entries).all();
  expect([client.name, project.name, entry.id]).toEqual(["Acme", "Site", "e1"]);
  expect([client.orgId, client.serverSeq, project.orgId, project.serverSeq]).toEqual([null, null, null, null]);
  expect([entry.orgId, entry.userId, entry.serverSeq]).toEqual([null, null, null]);
  expect(entry.endedAt).toBeNull(); // the running timer survives
  expect(db.select().from(syncSeq).all()).toEqual([{ id: 1, value: 0 }]);
});

test("client names are unique per organization; without one they stay unique, as before", () => {
  process.env.TRACK_DB = tempDb();
  const db = getDb();
  const add = (name: string, orgId?: string) => db.insert(clients).values({ name, orgId }).run();
  add("Acme");
  expect(() => add("Acme")).toThrow(); // local-only: still one namespace
  add("Acme", "org-a");
  add("Acme", "org-b"); // the same name in other organizations is fine
  expect(() => add("Acme", "org-a")).toThrow();
});

test("one running entry per user, and one for a local-only install", () => {
  process.env.TRACK_DB = tempDb();
  const db = getDb();
  const p = db.insert(projects).values({ name: "A" }).returning().get();
  const start = (userId?: string) =>
    db.insert(entries).values({ projectId: p.id, startedAt: new Date().toISOString(), userId }).run();
  start("u1");
  start("u2"); // another user may run a timer at the same time
  expect(() => start("u1")).toThrow();
  start(); // a local-only entry has no user, and is its own namespace
  expect(() => start()).toThrow();

  // a stopped or deleted timer no longer counts
  db.update(entries).set({ endedAt: new Date().toISOString() }).where(eq(entries.userId, "u1")).run();
  start("u1");
});

test("a write waits for another process's lock instead of failing", async () => {
  const path = tempDb();
  process.env.TRACK_DB = path;
  getDb(); // creates and migrates the file
  const holder = Bun.spawn(
    [
      "bun",
      "-e",
      `import { Database } from "bun:sqlite";
       const db = new Database(process.argv[1]);
       db.run("BEGIN IMMEDIATE");
       console.log("locked");
       await Bun.sleep(800);
       db.run("COMMIT");`,
      path,
    ],
    { stdout: "pipe", stderr: "inherit" },
  );
  await holder.stdout.getReader().read(); // it holds the write lock now
  const started = Date.now();
  getDb().insert(clients).values({ name: "Waited" }).run(); // would throw "database is locked" without a busy timeout
  expect(Date.now() - started).toBeGreaterThan(300);
  expect(
    getDb()
      .select()
      .from(clients)
      .all()
      .map((c) => c.name),
  ).toContain("Waited");
  await holder.exited;
});

test("migrating a v4 database adds the account tables and keeps every row", async () => {
  const { Database } = await import("bun:sqlite");
  const { existsSync } = await import("node:fs");
  const { migrations } = await import("../src/migrations.generated");
  const path = tempDb();
  const old = new Database(path, { create: true });
  for (const m of migrations.slice(0, 4)) for (const s of m.statements) old.run(s);
  old.run("PRAGMA user_version = 4");
  const ts = "2026-01-01T00:00:00Z";
  old.run(`INSERT INTO clients (id, name, code, created_at, updated_at) VALUES ('c1', 'Acme', 'AC', '${ts}', '${ts}')`);
  old.run(
    `INSERT INTO projects (id, client_id, name, number, created_at, updated_at) VALUES ('p1', 'c1', 'Site', 1, '${ts}', '${ts}')`,
  );
  old.run(
    `INSERT INTO entries (id, project_id, started_at, ended_at, created_at, updated_at) VALUES ('e1', 'p1', '${ts}', '${ts}', '${ts}', '${ts}')`,
  );
  old.close();

  process.env.TRACK_DB = path;
  const db = getDb();
  expect(existsSync(`${path}.bak-v4`)).toBe(true);
  expect(
    db
      .select()
      .from(entries)
      .all()
      .map((e) => e.id),
  ).toEqual(["e1"]);
  expect(
    db
      .select()
      .from(clients)
      .all()
      .map((c) => c.name),
  ).toEqual(["Acme"]);

  const { user, session, deviceCode } = await import("../src/schema");
  expect(db.select().from(user).all()).toEqual([]);
  expect(db.select().from(session).all()).toEqual([]);
  expect(db.select().from(deviceCode).all()).toEqual([]);
  const now = new Date();
  db.insert(user).values({ id: "u1", name: "Owner", email: "owner@example.com", createdAt: now, updatedAt: now }).run();
  db.insert(session)
    .values({ id: "s1", token: "t", userId: "u1", expiresAt: now, createdAt: now, updatedAt: now })
    .run();
  expect(() =>
    db
      .insert(session)
      .values({ id: "s2", token: "t2", userId: "nobody", expiresAt: now, createdAt: now, updatedAt: now })
      .run(),
  ).toThrow(); // FK
  expect(() =>
    db
      .insert(user)
      .values({ id: "u2", name: "Again", email: "owner@example.com", createdAt: now, updatedAt: now })
      .run(),
  ).toThrow(); // unique email
  db.delete(user).where(eq(user.id, "u1")).run();
  expect(db.select().from(session).all()).toEqual([]); // sessions go with their user
});
