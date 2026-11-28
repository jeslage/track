import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { getDb } from "../src/open";
import { clients, entries, projectMembers, projects } from "../src/schema";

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

test("migrating a v4 database keeps its rows and accounts, and adds the team tables", async () => {
  const { Database } = await import("bun:sqlite");
  const { existsSync } = await import("node:fs");
  const { migrations } = await import("../src/migrations.generated");
  const { member, organization, projectMembers, session, user } = await import("../src/schema");
  const path = tempDb();
  const old = new Database(path, { create: true });
  for (const m of migrations.slice(0, 5)) for (const s of m.statements) old.run(s);
  old.run("PRAGMA user_version = 5"); // 0000..0004 applied; the migration list is indexed from 0
  const ts = "2026-01-01T00:00:00Z";
  old.run(
    `INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES ('u1', 'Me', 'me@x.io', 0, 1, 1)`,
  );
  old.run(
    `INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id) VALUES ('s1', 9, 'tok', 1, 1, 'u1')`,
  );
  old.run(
    `INSERT INTO clients (id, name, code, org_id, created_at, updated_at) VALUES ('c1', 'Acme', 'AC', 'o1', '${ts}', '${ts}')`,
  );
  old.run(
    `INSERT INTO projects (id, name, number, org_id, created_at, updated_at) VALUES ('p1', 'Internal', 1, 'o1', '${ts}', '${ts}')`,
  );
  old.close();

  process.env.TRACK_DB = path;
  const db = getDb();
  expect(existsSync(`${path}.bak-v5`)).toBe(true);
  expect(
    db
      .select()
      .from(clients)
      .all()
      .map((c) => c.name),
  ).toEqual(["Acme"]);
  expect(
    db
      .select()
      .from(projects)
      .all()
      .map((p) => p.name),
  ).toEqual(["Internal"]);
  expect(db.select().from(user).all().length).toBe(1);
  expect(
    db
      .select()
      .from(session)
      .all()
      .map((s) => s.activeOrganizationId),
  ).toEqual([null]);
  expect(db.select().from(organization).all()).toEqual([]);
  expect(db.select().from(member).all()).toEqual([]);
  expect(db.select().from(projectMembers).all()).toEqual([]);
});

test("client codes are unique per organization among live clients; a deleted client lets go of its code", () => {
  process.env.TRACK_DB = tempDb();
  const db = getDb();
  const add = (name: string, code: string | null, orgId?: string) =>
    db.insert(clients).values({ name, code, orgId }).returning().get();
  add("Acme", "AC", "o1");
  add("Other", "AC", "o2"); // another organization
  add("No code", null, "o1");
  add("Also no code", null, "o1"); // clients without a code never clash
  expect(() => add("Acme two", "AC", "o1")).toThrow();
  const gone = add("Old", "OL", "o1");
  db.update(clients).set({ deletedAt: "2026-01-01T00:00:00Z" }).where(eq(clients.id, gone.id)).run();
  add("New", "OL", "o1");
  expect(() => add("Local", "AC")).not.toThrow(); // local-only is its own namespace
  expect(() => add("Local two", "AC")).toThrow();
});

test("projects without a client are numbered per organization, once each", () => {
  process.env.TRACK_DB = tempDb();
  const db = getDb();
  const add = (name: string, number: number, orgId?: string, clientId?: string) =>
    db.insert(projects).values({ name, number, orgId, clientId }).run();
  add("A", 1, "o1");
  add("B", 1, "o2"); // another organization starts at 1 again
  add("C", 1); // so does a local-only install
  expect(() => add("D", 1, "o1")).toThrow();
  add("Unnumbered", 0, "o1");
  add("Unnumbered two", 0, "o1"); // 0 means not numbered yet; parked (negative) numbers may repeat too
  const c = db.insert(clients).values({ name: "Acme", orgId: "o1" }).returning().get();
  add("E", 1, "o1", c.id); // a client's own counter is separate
  expect(() => add("F", 1, "o1", c.id)).toThrow();
});

test("a person is in an organization once, and a project has each person once", () => {
  process.env.TRACK_DB = tempDb();
  const db = getDb();
  db.run(
    sql`INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES ('u1', 'A', 'a@x.io', 0, 1, 1)`,
  );
  db.run(sql`INSERT INTO organization (id, name, slug, created_at) VALUES ('o1', 'Org', 'org', 1)`);
  db.run(
    sql`INSERT INTO member (id, organization_id, user_id, role, created_at) VALUES ('m1', 'o1', 'u1', 'owner', 1)`,
  );
  expect(() =>
    db.run(
      sql`INSERT INTO member (id, organization_id, user_id, role, created_at) VALUES ('m2', 'o1', 'u1', 'member', 1)`,
    ),
  ).toThrow();
  const p = db.insert(projects).values({ name: "A" }).returning().get();
  db.insert(projectMembers).values({ projectId: p.id, userId: "u1", role: "lead" }).run();
  expect(() => db.insert(projectMembers).values({ projectId: p.id, userId: "u1" }).run()).toThrow();
});

test("the migration that dropped the project owner role turns those members and invitations into members", async () => {
  const { migrations } = await import("../src/migrations.generated");
  const { Database } = await import("bun:sqlite");
  const step = migrations.find((m) => m.name.endsWith("drop_project_owner_role"));
  expect(step).toBeDefined();
  const raw = new Database(":memory:");
  raw.run("CREATE TABLE member (id text, role text)");
  raw.run("CREATE TABLE invitation (id text, role text)");
  for (const [table, rows] of [
    ["member", ["owner", "admin", "project_owner", "member"]],
    ["invitation", ["project_owner", "admin"]],
  ] as const)
    rows.forEach((role, i) => {
      raw.run(`INSERT INTO ${table} VALUES ('${i}', '${role}')`);
    });
  for (const statement of step?.statements ?? []) raw.run(statement);
  const roles = (table: string) =>
    (raw.query(`SELECT role FROM ${table} ORDER BY id`).all() as { role: string }[]).map((r) => r.role);
  expect(roles("member")).toEqual(["owner", "admin", "member", "member"]);
  expect(roles("invitation")).toEqual(["member", "admin"]);
});
