import { afterAll, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { clients, entries, getDb, projects, syncSeq } = await import("@track/db");
const { eq } = await import("drizzle-orm");
const { pullChanges, pushCatalog, pushEntries, serverId } = await import("../src/sync-server");
const { insertRow, putRow, useSyncRole } = await import("../src/store");
type EntryRow = import("@track/sync").EntryRow;
type ClientRow = import("@track/sync").ClientRow;
type ProjectRow = import("@track/sync").ProjectRow;
type Change = import("@track/sync").Change;

const actor = { userId: "u1", orgId: null };
useSyncRole({ kind: "server", userId: "u1", orgId: null });
afterAll(() => useSyncRole({ kind: "client" }));

const counter = () => getDb().select().from(syncSeq).get()?.value as number;
const at = (m: number) => new Date(Date.UTC(2026, 0, 1, 9, m)).toISOString();
const NOW = at(200);
let n = 0;

const project = (name: string, over: Partial<typeof projects.$inferInsert> = {}) =>
  insertRow(projects, { name, ...over });
function wire(over: Partial<EntryRow> & { projectId: string }): EntryRow {
  return {
    id: `w${++n}`,
    description: null,
    startedAt: at(0),
    endedAt: at(30),
    branch: null,
    source: "cli",
    userId: null,
    orgId: null,
    createdAt: at(0),
    updatedAt: at(30),
    deletedAt: null,
    serverSeq: null,
    ...over,
  };
}
const wireClient = (over: Partial<ClientRow> = {}): ClientRow => ({
  id: `wc${++n}`,
  name: "Acme",
  code: "AC",
  color: null,
  notes: null,
  currency: null,
  rateCents: null,
  properties: [],
  createdAt: at(0),
  updatedAt: at(10),
  deletedAt: null,
  orgId: null,
  serverSeq: null,
  ...over,
});
const wireProject = (over: Partial<ProjectRow> = {}): ProjectRow => ({
  id: `wp${++n}`,
  clientId: null,
  name: "Site",
  number: 1,
  slug: null,
  color: null,
  archived: null,
  plannedMinutes: null,
  rateCents: null,
  properties: [],
  notes: null,
  billable: true,
  createdAt: at(0),
  updatedAt: at(10),
  deletedAt: null,
  orgId: null,
  serverSeq: null,
  ...over,
});
const stored = (id: string) => getDb().select().from(entries).where(eq(entries.id, id)).get();

test("the server has a stable id", () => {
  const id = serverId();
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  expect(serverId()).toBe(id);
});

test("anything a server does needs the server role", () => {
  useSyncRole({ kind: "client" });
  try {
    expect(() => pullChanges(actor, 0, 10)).toThrow("Not a sync server");
    expect(() => pushEntries(actor, [])).toThrow("Not a sync server");
  } finally {
    useSyncRole({ kind: "server", userId: "u1", orgId: null });
  }
});

test("pushing entries: numbered and stamped, replays change nothing, unknown projects are refused", () => {
  const p = project("Push project");
  const e = wire({ projectId: p.id });

  const first = pushEntries(actor, [e], NOW);
  expect(first[0].status).toBe("accepted");
  const row = (first[0] as { row: EntryRow }).row;
  expect([row.userId, row.orgId]).toEqual(["u1", null]);
  expect(row.serverSeq).toBeGreaterThan(0);

  const after = counter();
  const replay = pushEntries(actor, [e], NOW);
  expect(replay[0]).toEqual({ status: "accepted", id: e.id, row });
  expect(counter()).toBe(after); // nothing written, nothing numbered

  const orphan = pushEntries(actor, [wire({ projectId: "no-such-project" })], NOW);
  expect(orphan[0]).toMatchObject({ status: "rejected", reason: "missing_parent" });
});

test("an older version of an entry loses, and an entry of another user can't be touched", () => {
  const p = project("Conflict project");
  const e = wire({ projectId: p.id, description: "new", updatedAt: at(50) });
  pushEntries(actor, [e], NOW);

  const stale = pushEntries(actor, [{ ...e, description: "old", updatedAt: at(40) }], NOW)[0];
  expect(stale.status).toBe("rewritten");
  expect((stale as { row: EntryRow }).row.description).toBe("new");
  expect(stored(e.id)?.description).toBe("new");

  const theirs = insertRow(entries, { projectId: p.id, startedAt: at(0), endedAt: at(5), userId: "u2" });
  const taken = pushEntries(actor, [wire({ id: theirs.id, projectId: p.id, updatedAt: at(190) })], NOW);
  expect(taken[0]).toMatchObject({ status: "rejected", reason: "forbidden" });
  expect(stored(theirs.id)?.userId).toBe("u2");
});

test("two running timers: the later start wins and the other is ended and numbered", () => {
  const p = project("Timer project");
  const first = pushEntries(
    actor,
    [wire({ projectId: p.id, id: "t-first", startedAt: at(10), endedAt: null, updatedAt: at(10) })],
    NOW,
  );
  const seqBefore = (first[0] as { row: EntryRow }).row.serverSeq as number;

  const second = pushEntries(
    actor,
    [wire({ projectId: p.id, id: "t-second", startedAt: at(60), endedAt: null, updatedAt: at(60) })],
    NOW,
  );
  expect(second[0].status).toBe("accepted");
  expect(stored("t-first")?.endedAt).toBe(at(60));
  expect(stored("t-first")?.serverSeq).toBeGreaterThan(seqBefore); // devices will pull the change

  // an earlier timer arriving late is ended when the running one started
  const late = pushEntries(
    actor,
    [wire({ projectId: p.id, id: "t-late", startedAt: at(20), endedAt: null, updatedAt: at(20) })],
    NOW,
  )[0];
  expect(late).toMatchObject({ status: "rewritten", notes: ["ended_by_newer_timer"] });
  expect(stored("t-late")?.endedAt).toBe(at(60));
  expect(
    getDb()
      .select()
      .from(entries)
      .where(eq(entries.userId, "u1"))
      .all()
      .filter((e) => e.endedAt === null && e.deletedAt === null),
  ).toHaveLength(1);
});

test("pulling: the user's own entries and the organization's rows, tombstones included, paged by cursor", () => {
  const p = project("Pull project");
  const mine = [1, 2, 3].map((i) =>
    insertRow(entries, { projectId: p.id, startedAt: at(i), endedAt: at(i + 1), description: `mine${i}` }),
  );
  const theirs = insertRow(entries, { projectId: p.id, startedAt: at(9), endedAt: at(10), userId: "u2" });
  const elsewhere = insertRow(clients, { name: "Other org client", orgId: "another-org" });
  const gone = insertRow(entries, { projectId: p.id, startedAt: at(20), endedAt: at(21), deletedAt: at(22) });

  const seen: Change[] = [];
  let since = 0;
  const cursors: number[] = [];
  for (;;) {
    const page = pullChanges(actor, since, 3);
    expect(page.nextSince).toBeGreaterThanOrEqual(since);
    seen.push(...page.changes);
    cursors.push(page.nextSince);
    since = page.nextSince;
    if (!page.hasMore) break;
  }
  const ids = seen.map((c) => c.row.id);
  for (const e of mine) expect(ids).toContain(e.id);
  expect(ids).toContain(p.id);
  expect(ids).toContain(gone.id); // a tombstone is a change like any other
  expect(ids).not.toContain(theirs.id); // someone else's entry
  expect(ids).not.toContain(elsewhere.id); // another organization's client
  expect(cursors).toEqual([...cursors].sort((a, b) => a - b));
  const seqs = seen.map((c) => c.row.serverSeq as number);
  expect(seqs).toEqual([...seqs].sort((a, b) => a - b)); // oldest first across tables

  expect(pullChanges(actor, since, 3)).toEqual({ changes: [], nextSince: since, hasMore: false });
});

test("a catalog creates what the server doesn't have, keeping ids and free numbers", () => {
  const c = wireClient({ name: "Fresh client", code: "FC" });
  const p1 = wireProject({ clientId: c.id, name: "First", number: 3 });
  const p2 = wireProject({ clientId: c.id, name: "Second", number: 3 }); // taken by p1 in the same upload
  const answer = pushCatalog(actor, { clients: [c], projects: [p1, p2] });

  expect(answer.clients[0]).toMatchObject({ localId: c.id, row: { id: c.id, name: "Fresh client", code: "FC" } });
  expect(answer.clients[0].row.serverSeq).toBeGreaterThan(0);
  expect(answer.projects.map((x) => [x.localId, x.row.id])).toEqual([
    [p1.id, p1.id],
    [p2.id, p2.id],
  ]);
  expect(answer.projects[0].row.number).toBe(3); // free: kept
  expect(answer.projects[1].row.number).toBe(4); // taken: the server's next
  expect(answer.projects[0].row.clientId).toBe(c.id);

  const seq = counter();
  const again = pushCatalog(actor, { clients: [c], projects: [p1, p2] }); // a replay: the server's rows, nothing written
  expect(again.projects.map((x) => x.row.number)).toEqual([3, 4]);
  expect(counter()).toBe(seq);
});

test("a catalog matches the same thing under another id to the server's row", () => {
  const server = insertRow(clients, { name: "Matchable", code: "MT" });
  const serverProject = insertRow(projects, { name: "Landing", clientId: server.id, number: 1 });
  const c = wireClient({ name: "  matchable ", code: "ZZ" });
  const p = wireProject({ clientId: c.id, name: "landing" });
  const answer = pushCatalog(actor, { clients: [c], projects: [p] });
  expect(answer.clients[0]).toMatchObject({ localId: c.id, row: { id: server.id, code: "MT" } });
  expect(answer.projects[0]).toMatchObject({ localId: p.id, row: { id: serverProject.id, clientId: server.id } });
});

test("a client that only shares a code is another client and gets its own code; a deleted name isn't reused", () => {
  const owner = insertRow(clients, { name: "Code owner", code: "CO" });
  const other = pushCatalog(actor, { clients: [wireClient({ name: "Cobalt", code: "co" })], projects: [] });
  expect(other.clients[0].row.id).not.toBe(owner.id); // never merged on a code alone
  expect(other.clients[0].row.name).toBe("Cobalt");
  expect(other.clients[0].row.code).not.toBe("co");
  expect(other.clients[0].row.code).toMatch(/^[A-Z][A-Z0-9]{1,7}$/);

  insertRow(clients, { name: "Departed", code: "DP", deletedAt: at(5) }); // names stay unique even when deleted
  const reborn = pushCatalog(actor, { clients: [wireClient({ name: "Departed", code: "DQ" })], projects: [] });
  expect(reborn.clients[0].row.name).toBe("Departed (2)");
});

test("rows written to the server's database outside the API are numbered before anything is pulled", () => {
  useSyncRole({ kind: "client" }); // e.g. the CLI on the server's own machine
  const p = project("Written by the CLI");
  const e = insertRow(entries, { projectId: p.id, startedAt: at(0), endedAt: at(5) });
  useSyncRole({ kind: "server", userId: "u1", orgId: null });
  expect([p.serverSeq, e.serverSeq]).toEqual([null, null]);

  const seen: string[] = [];
  let since = 0;
  for (;;) {
    const page = pullChanges(actor, since, 50);
    seen.push(...page.changes.map((c) => c.row.id));
    since = page.nextSince;
    if (!page.hasMore) break;
  }
  expect(seen).toContain(p.id);
  expect(seen).toContain(e.id);
  expect(stored(e.id)?.userId).toBe("u1"); // and given the server's user, or it wouldn't be this user's
});

test("an upload can't overwrite a row of another organization that has the same id", () => {
  insertRow(clients, { id: "shared-id", name: "Theirs", orgId: "another-org" });
  expect(() => pushCatalog(actor, { clients: [wireClient({ id: "shared-id", name: "Mine" })], projects: [] })).toThrow(
    "already used",
  );
  const theirs = getDb().select().from(clients).where(eq(clients.id, "shared-id")).get();
  expect([theirs?.name, theirs?.orgId]).toEqual(["Theirs", "another-org"]);

  insertRow(projects, { id: "shared-project", name: "Theirs", orgId: "another-org" });
  expect(() => pushCatalog(actor, { clients: [], projects: [wireProject({ id: "shared-project" })] })).toThrow(
    "already used",
  );
});

test("an entry that can't be right is rejected", () => {
  const p = project("Invalid entries");
  const backwards = pushEntries(actor, [wire({ projectId: p.id, startedAt: at(60), endedAt: at(30) })], NOW);
  expect(backwards[0]).toMatchObject({ status: "rejected", reason: "invalid" });
  const future = pushEntries(actor, [wire({ projectId: p.id, startedAt: at(500), endedAt: null })], NOW);
  expect(future[0]).toMatchObject({ status: "rejected", reason: "invalid" });
});

test("an uploaded change to a row the server has wins only if it is newer", () => {
  const server = insertRow(clients, { name: "Editable", code: "ED", notes: "server" });
  const row = getDb().select().from(clients).where(eq(clients.id, server.id)).get() as ClientRow;

  const older = pushCatalog(actor, { clients: [{ ...row, notes: "stale edit", updatedAt: at(-60) }], projects: [] });
  expect(older.clients[0].row.notes).toBe("server");

  const newerEdit = pushCatalog(actor, {
    clients: [{ ...row, notes: "fresh edit", updatedAt: new Date(Date.now() + 1000).toISOString() }],
    projects: [],
  });
  expect(newerEdit.clients[0].row.notes).toBe("fresh edit");
  expect(newerEdit.clients[0].row.serverSeq).toBeGreaterThan(row.serverSeq as number);
});

test("a deleted project is uploaded as a tombstone, so entries on it have a parent", () => {
  const gone = wireProject({ name: "Retired", deletedAt: at(40), updatedAt: at(40) });
  const answer = pushCatalog(actor, { clients: [], projects: [gone] });
  expect(answer.projects[0].row.deletedAt).toBe(at(40));
  const entry = pushEntries(actor, [wire({ projectId: gone.id, deletedAt: at(41), updatedAt: at(41) })], NOW);
  expect(entry[0].status).toBe("accepted");
});

test("putRow numbering means a catalog and pushes share one counter", () => {
  const before = counter();
  pushCatalog(actor, { clients: [wireClient({ name: "Counted" })], projects: [] });
  const p = project("Counted project");
  pushEntries(actor, [wire({ projectId: p.id })], NOW);
  expect(counter()).toBeGreaterThan(before + 2);
  expect(putRow).toBeDefined();
});

test("a project's notes are uploaded, stored and an uploaded edit wins only if newer", () => {
  const p = wireProject({ name: "Noted", notes: "**first**" });
  expect(pushCatalog(actor, { clients: [], projects: [p] }).projects[0].row.notes).toBe("**first**");
  const row = getDb().select().from(projects).where(eq(projects.id, p.id)).get() as ProjectRow;
  expect(row.notes).toBe("**first**");

  const stale = pushCatalog(actor, { clients: [], projects: [{ ...row, notes: "stale", updatedAt: at(-60) }] });
  expect(stale.projects[0].row.notes).toBe("**first**");
  const fresh = pushCatalog(actor, {
    clients: [],
    projects: [{ ...row, notes: "- fresh", updatedAt: new Date(Date.now() + 1000).toISOString() }],
  });
  expect(fresh.projects[0].row.notes).toBe("- fresh");
});
