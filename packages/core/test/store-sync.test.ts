import { afterEach, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { clients, entries, getDb, projects, syncSeq } = await import("@track/db");
const { eq } = await import("drizzle-orm");
const { insertRow, putRow, softDelete, updateRow, updateWhere } = await import("../src/store");
const { adoptEntries, claimLocalRows, useSyncRole } = await import("../src/index");

afterEach(() => useSyncRole({ kind: "client" }));

const db = () => getDb();
const counter = () => db().select().from(syncSeq).get()?.value;
const seqOf = (id: string) => db().select().from(entries).where(eq(entries.id, id)).get()?.serverSeq;
const newProject = (name: string) => insertRow(projects, { name });
const newEntry = (projectId: string, over: Partial<typeof entries.$inferInsert> = {}) =>
  insertRow(entries, {
    projectId,
    startedAt: "2026-01-01T09:00:00.000Z",
    endedAt: "2026-01-01T10:00:00.000Z",
    ...over,
  });

test("on a client, a local write leaves a row dirty: no number, and an edit takes the number away", () => {
  const p = newProject("Client side");
  const e = newEntry(p.id);
  expect([p.serverSeq, e.serverSeq]).toEqual([null, null]);

  putRow(entries, { ...e, serverSeq: 7 }); // the server numbered it
  expect(seqOf(e.id)).toBe(7);
  updateRow(entries, e.id, { description: "edited" });
  expect(seqOf(e.id)).toBeNull();

  putRow(entries, { ...e, serverSeq: 9 });
  updateWhere(entries, eq(entries.projectId, p.id), { description: "bulk" });
  expect(seqOf(e.id)).toBeNull();
  putRow(entries, { ...e, serverSeq: 11 });
  softDelete(entries, e.id);
  expect(seqOf(e.id)).toBeNull();
  expect(counter()).toBe(0); // a client never touches the counter
});

test("putRow on a client stores the row exactly as given, replacing by id", () => {
  const p = newProject("Verbatim");
  const e = newEntry(p.id);
  const fromServer = {
    ...e,
    description: "from the server",
    updatedAt: "2026-02-02T00:00:00.000Z",
    serverSeq: 42,
    userId: "u1",
    orgId: "o1",
  };
  expect(putRow(entries, fromServer)).toEqual(fromServer);
  expect(db().select().from(entries).where(eq(entries.id, e.id)).all()).toEqual([fromServer]);
});

test("on a server every write gets its own, increasing number, and new rows the server's org and user", () => {
  useSyncRole({ kind: "server", userId: "owner", orgId: "org" });
  const before = counter() ?? 0;
  const c = insertRow(clients, { name: "Srv client" });
  const p = insertRow(projects, { name: "Srv project", clientId: c.id });
  const e = newEntry(p.id);
  expect([c.serverSeq, p.serverSeq, e.serverSeq]).toEqual([before + 1, before + 2, before + 3]);
  expect([c.orgId, p.orgId, e.orgId, e.userId]).toEqual(["org", "org", "org", "owner"]);

  const edited = updateRow(entries, e.id, { description: "x" });
  expect(edited.serverSeq).toBe(before + 4);
  expect(edited.userId).toBe("owner");
  expect(counter()).toBe(before + 4);
});

test("a bulk update or a delete on a server numbers each row separately", () => {
  useSyncRole({ kind: "server", userId: "owner", orgId: "org" });
  const p = newProject("Bulk");
  const [a, b, c] = [newEntry(p.id), newEntry(p.id), newEntry(p.id)];
  updateWhere(entries, eq(entries.projectId, p.id), { description: "all" });
  const seqs = [a, b, c].map((e) => seqOf(e.id) as number);
  expect(new Set(seqs).size).toBe(3);
  expect(Math.min(...seqs)).toBeGreaterThan(c.serverSeq as number);

  softDelete(entries, a.id);
  expect(seqOf(a.id)).toBe(Math.max(...seqs) + 1);
});

test("putRow on a server keeps the content and numbers the row", () => {
  useSyncRole({ kind: "server", userId: "owner", orgId: "org" });
  const p = newProject("Put");
  const e = newEntry(p.id);
  const next = counter() as number;
  const stored = putRow(entries, {
    ...e,
    description: "pushed",
    updatedAt: "2026-03-03T00:00:00.000Z",
    serverSeq: null,
  });
  expect(stored.serverSeq).toBe(next + 1);
  expect(stored.description).toBe("pushed");
  expect(stored.updatedAt).toBe("2026-03-03T00:00:00.000Z"); // the edit keeps the time it was made
});

test("claimLocalRows numbers rows a database already had, oldest first, without counting as an edit", () => {
  const c = insertRow(clients, { name: "Old client" });
  const p = insertRow(projects, { name: "Old project", clientId: c.id });
  const e = newEntry(p.id);
  const stamps = [c, p, e].map((r) => r.updatedAt);

  useSyncRole({ kind: "server", userId: "owner", orgId: "org" });
  const claimed = claimLocalRows();
  expect(claimed).toBeGreaterThanOrEqual(3);

  const [c2, p2, e2] = [
    db().select().from(clients).where(eq(clients.id, c.id)).get(),
    db().select().from(projects).where(eq(projects.id, p.id)).get(),
    db().select().from(entries).where(eq(entries.id, e.id)).get(),
  ];
  expect((c2?.serverSeq as number) < (p2?.serverSeq as number)).toBe(true);
  expect((p2?.serverSeq as number) < (e2?.serverSeq as number)).toBe(true);
  expect([c2?.orgId, e2?.userId]).toEqual(["org", "owner"]);
  expect([c2?.updatedAt, p2?.updatedAt, e2?.updatedAt]).toEqual(stamps);
  expect(claimLocalRows()).toBe(0); // idempotent
});

test("claimLocalRows does nothing on a client", () => {
  newProject("Unclaimed");
  expect(claimLocalRows()).toBe(0);
});

test("two writes to a row in the same millisecond still get different times, so an edit is always detectable", () => {
  const p = newProject("Same millisecond");
  const seen = new Set<string>([p.updatedAt]);
  for (let i = 0; i < 20; i++) seen.add(updateRow(projects, p.id, { name: `Edit ${i}` }).updatedAt);
  expect(seen.size).toBe(21); // every write a new, later time
  const times = [...seen].sort();
  expect(times[times.length - 1] > times[0]).toBe(true);
});

test("the first account takes over entries of no user and of the server's old user, and nobody else's", () => {
  useSyncRole({ kind: "server", userId: "owner", orgId: null });
  const p = newProject("Adoption");
  const none = newEntry(p.id, { userId: null });
  const old = newEntry(p.id, { userId: "owner" });
  const other = newEntry(p.id, { userId: "someone-else" });
  const already = newEntry(p.id, { userId: "new-owner" });
  const seqBefore = [none, old, other, already].map((e) => e.serverSeq);

  // (the database is shared with the tests above, which left entries of the server's own user)
  const eligible = db()
    .select()
    .from(entries)
    .all()
    .filter((e) => e.userId === null || e.userId === "owner").length;
  expect(eligible).toBeGreaterThanOrEqual(2);
  expect(adoptEntries("new-owner", [null, "owner"])).toBe(eligible);
  const owners = [none, old, other, already].map((e) => db().select().from(entries).where(eq(entries.id, e.id)).get());
  expect(owners.map((e) => e?.userId)).toEqual(["new-owner", "new-owner", "someone-else", "new-owner"]);
  // the ones that changed hands are renumbered, so a device pulls them again; the others are untouched
  expect([owners[0]?.serverSeq, owners[1]?.serverSeq].every((s, i) => (s as number) > (seqBefore[i] as number))).toBe(
    true,
  );
  expect([owners[2]?.serverSeq, owners[3]?.serverSeq]).toEqual([seqBefore[2], seqBefore[3]]);
  expect(adoptEntries("new-owner", [null, "owner"])).toBe(0); // done once

  useSyncRole({ kind: "client" });
  expect(adoptEntries("new-owner", [null])).toBe(0); // only a server does this
});
