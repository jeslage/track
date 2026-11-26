import { afterEach, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { clients, entries, getDb, projects } = await import("@track/db");
const { eq, isNull } = await import("drizzle-orm");
const { pagePull } = await import("@track/sync");
const { insertRow, updateRow } = await import("../src/store");
const { deleteMeta, getMeta, setMeta } = await import("../src/meta");
const { applyPulled, pendingCount, resetSync, SyncBusyError, syncNow, syncState } = await import("../src/sync-client");
const { statusSnapshot } = await import("../src/status");
const { TrackError } = await import("../src/errors");
type Transport = import("@track/sync").Transport;
type Change = import("@track/sync").Change;
type EntryRow = import("@track/sync").EntryRow;
type ClientRow = import("@track/sync").ClientRow;
type ProjectRow = import("@track/sync").ProjectRow;

// The client's side of sync against a scripted server: it answers like the real one would, without the database.

const at = (m: number) => new Date(Date.UTC(2026, 0, 1, 9, m)).toISOString();
const db = () => getDb();
const row = <T extends { id: string }>(table: "clients" | "projects" | "entries", id: string) =>
  (table === "clients"
    ? db().select().from(clients).where(eq(clients.id, id)).get()
    : table === "projects"
      ? db().select().from(projects).where(eq(projects.id, id)).get()
      : db().select().from(entries).where(eq(entries.id, id)).get()) as T | undefined;

/** A server that knows `changes` and answers uploads with `onCatalog`/`onPush`, numbering from 100. */
function fakeServer(
  opts: {
    serverId?: string;
    protocol?: number;
    changes?: Change[];
    onCatalog?: Transport["catalog"];
    onPush?: Transport["push"];
  } = {},
) {
  const calls = { catalog: 0, push: 0, pull: 0 };
  let seq = 100;
  const transport: Transport = {
    me: async () => ({ protocol: opts.protocol ?? 1, userId: "u1", orgId: null, serverId: opts.serverId ?? "srv-1" }),
    pull: async (since, limit = 500) => {
      calls.pull++;
      return pagePull(opts.changes ?? [], since, limit);
    },
    push: async (sent) => {
      calls.push++;
      if (opts.onPush) return opts.onPush(sent);
      return {
        results: sent.map((e) => ({
          status: "accepted" as const,
          id: e.id,
          row: { ...e, userId: "u1", serverSeq: ++seq },
        })),
      };
    },
    catalog: async (rows) => {
      calls.catalog++;
      if (opts.onCatalog) return opts.onCatalog(rows);
      return {
        clients: rows.clients.map((c) => ({ localId: c.id, row: { ...c, serverSeq: ++seq } })),
        projects: rows.projects.map((p) => ({ localId: p.id, row: { ...p, serverSeq: ++seq } })),
      };
    },
  };
  return { transport, calls };
}

const wireClient = (over: Partial<ClientRow> = {}): ClientRow => ({
  id: "c",
  name: "Acme",
  code: "AC",
  color: null,
  notes: null,
  createdAt: at(0),
  updatedAt: at(0),
  deletedAt: null,
  orgId: null,
  serverSeq: 1,
  ...over,
});
const wireProject = (over: Partial<ProjectRow> = {}): ProjectRow => ({
  id: "p",
  clientId: null,
  name: "Site",
  number: 1,
  slug: null,
  color: null,
  tags: [],
  archived: null,
  plannedMinutes: null,
  createdAt: at(0),
  updatedAt: at(0),
  deletedAt: null,
  orgId: null,
  serverSeq: 2,
  ...over,
});
const wireEntry = (over: Partial<EntryRow> = {}): EntryRow => ({
  id: "e",
  projectId: "p",
  description: null,
  startedAt: at(0),
  endedAt: at(30),
  branch: null,
  tags: [],
  source: "cli",
  userId: "u1",
  orgId: null,
  createdAt: at(0),
  updatedAt: at(30),
  deletedAt: null,
  serverSeq: 3,
  ...over,
});

afterEach(() => {
  // every test starts from a database that has never synced
  db().delete(entries).run();
  db().delete(projects).run();
  db().delete(clients).run();
  for (const key of ["sync.serverId", "sync.since", "sync.lastAt", "sync.lock"]) deleteMeta(key);
});

test("a fresh device pulls everything, page by page, and remembers where it got to", async () => {
  const changes: Change[] = [
    { table: "client", row: wireClient({ serverSeq: 1 }) },
    { table: "project", row: wireProject({ id: "p", clientId: "c", serverSeq: 2 }) },
    { table: "entry", row: wireEntry({ id: "e1", serverSeq: 3 }) },
    { table: "entry", row: wireEntry({ id: "e2", serverSeq: 4, startedAt: at(40), endedAt: at(50) }) },
  ];
  const { transport, calls } = fakeServer({ changes });
  const summary = await syncNow({ transport, pageSize: 2 });

  expect(summary.pulled).toEqual({ applied: 4, skipped: 0 });
  expect(calls.pull).toBe(2);
  expect(
    db()
      .select()
      .from(entries)
      .all()
      .map((e) => e.id)
      .sort(),
  ).toEqual(["e1", "e2"]);
  expect(syncState()).toMatchObject({ linked: true, serverId: "srv-1", since: 4 });
  expect(syncState().lastSyncedAt).not.toBeNull();
  expect(pendingCount()).toBe(0);

  const again = await syncNow({ transport });
  expect(again.pulled).toEqual({ applied: 0, skipped: 0 }); // the cursor means nothing is fetched twice
});

test("local clients, projects and entries are uploaded; when the server matches one, its ids replace ours", async () => {
  const c = insertRow(clients, { name: "Acme", code: "AC" });
  const p = insertRow(projects, { name: "Site", clientId: c.id, number: 1 });
  const e = insertRow(entries, { projectId: p.id, startedAt: at(0), endedAt: at(30) });
  expect(pendingCount()).toBe(3);

  let pushedProjectId = "";
  const { transport } = fakeServer({
    onCatalog: async (rows) => ({
      // the server already had this client under another id
      clients: rows.clients.map((x) => ({ localId: x.id, row: { ...x, id: "server-client", serverSeq: 10 } })),
      projects: rows.projects.map((x) => ({ localId: x.id, row: { ...x, clientId: "server-client", serverSeq: 11 } })),
    }),
    onPush: async (sent) => {
      pushedProjectId = sent[0].projectId;
      return {
        results: sent.map((x) => ({
          status: "accepted" as const,
          id: x.id,
          row: { ...x, userId: "u1", serverSeq: 12 },
        })),
      };
    },
  });
  const summary = await syncNow({ transport });

  expect(summary.catalog).toEqual({ clients: 1, projects: 1, matched: 1 });
  expect(row("clients", c.id)).toBeUndefined();
  expect(row<ClientRow>("clients", "server-client")?.serverSeq).toBe(10);
  expect(row<ProjectRow>("projects", p.id)?.clientId).toBe("server-client"); // repointed
  expect(pushedProjectId).toBe(p.id);
  expect(row<EntryRow>("entries", e.id)?.serverSeq).toBe(12);
  expect(summary.pushed.accepted).toBe(1);
  expect(pendingCount()).toBe(0);
});

test("a local twin of a client we already have is merged into it", async () => {
  db().insert(clients).values({ id: "server-client", name: "Acme", code: "AC", serverSeq: 5 }).run(); // pulled earlier
  const twin = insertRow(clients, { name: "Acme again" });
  const p = insertRow(projects, { name: "Twin's project", clientId: twin.id, number: 1 });

  const { transport } = fakeServer({
    onCatalog: async (rows) => ({
      clients: rows.clients.map((x) => ({
        localId: x.id,
        row: { ...wireClient({ id: "server-client", serverSeq: 5 }) },
      })),
      projects: rows.projects.map((x) => ({ localId: x.id, row: { ...x, clientId: "server-client", serverSeq: 6 } })),
    }),
  });
  await syncNow({ transport });
  expect(row("clients", twin.id)).toBeUndefined();
  expect(
    db()
      .select()
      .from(clients)
      .all()
      .map((c) => c.id),
  ).toEqual(["server-client"]);
  expect(row<ProjectRow>("projects", p.id)?.clientId).toBe("server-client");
});

test("an entry on a project the server didn't take stays here, counted as blocked", async () => {
  const p = insertRow(projects, { name: "Unwanted", number: 1 });
  const e = insertRow(entries, { projectId: p.id, startedAt: at(0), endedAt: at(5) });
  const { transport, calls } = fakeServer({ onCatalog: async () => ({ clients: [], projects: [] }) }); // answers nothing
  const summary = await syncNow({ transport });
  expect(summary.blocked).toBe(1);
  expect(calls.push).toBe(0);
  expect(row<EntryRow>("entries", e.id)?.serverSeq).toBeNull();
});

test("a rejected entry stays dirty and is reported; one edited while the push was out is kept for next time", async () => {
  db().insert(projects).values({ id: "p", name: "P", number: 1, serverSeq: 2 }).run();
  const rejectedOne = insertRow(entries, { projectId: "p", startedAt: at(0), endedAt: at(5), description: "bad" });
  const editedOne = insertRow(entries, { projectId: "p", startedAt: at(10), endedAt: at(15), description: "before" });

  const { transport } = fakeServer({
    onPush: async (sent) => {
      updateRow(entries, editedOne.id, { description: "typed while pushing" }); // the user edits during the request
      return {
        results: sent.map((x) =>
          x.id === rejectedOne.id
            ? { status: "rejected" as const, id: x.id, reason: "forbidden" as const }
            : { status: "accepted" as const, id: x.id, row: { ...x, serverSeq: 50 } },
        ),
      };
    },
  });
  const summary = await syncNow({ transport });
  expect(summary.pushed.rejected).toEqual([{ id: rejectedOne.id, reason: "forbidden" }]);
  expect(summary.pushed.keptDirty).toBe(1);
  expect(row<EntryRow>("entries", rejectedOne.id)?.serverSeq).toBeNull();
  const kept = row<EntryRow>("entries", editedOne.id);
  expect([kept?.description, kept?.serverSeq]).toEqual(["typed while pushing", null]); // not overwritten by the answer
});

test("a timer the server ended because another one started later is reported", async () => {
  db().insert(projects).values({ id: "p", name: "P", number: 1, serverSeq: 2 }).run();
  const e = insertRow(entries, { projectId: "p", startedAt: at(0) });
  const { transport } = fakeServer({
    onPush: async (sent) => ({
      results: sent.map((x) => ({
        status: "rewritten" as const,
        id: x.id,
        row: { ...x, endedAt: at(60), serverSeq: 51 },
        notes: ["ended_by_newer_timer" as const],
      })),
    }),
  });
  const summary = await syncNow({ transport });
  expect(summary.pushed.rewritten).toBe(1);
  expect(summary.notes[0]).toContain("another device");
  expect(row<EntryRow>("entries", e.id)?.endedAt).toBe(at(60));
});

test("a server that speaks another protocol, or a different server, is refused with advice", async () => {
  const older = fakeServer({ protocol: 2 }).transport;
  await expect(syncNow({ transport: older })).rejects.toThrow("Update track");
  const newer = fakeServer({ protocol: 0 }).transport;
  await expect(syncNow({ transport: newer })).rejects.toThrow("Update the server");

  await syncNow({ transport: fakeServer({ serverId: "srv-1" }).transport });
  const other = fakeServer({ serverId: "srv-2" }).transport;
  await expect(syncNow({ transport: other })).rejects.toThrow("different server");

  resetSync(); // pointing at the new server on purpose
  expect(syncState().linked).toBe(false);
  await syncNow({ transport: other });
  expect(syncState().serverId).toBe("srv-2");
});

test("resetSync makes every row dirty again without touching their times", async () => {
  const c = insertRow(clients, { name: "Reset" });
  const p = insertRow(projects, { name: "Reset project", clientId: c.id, number: 1 });
  await syncNow({ transport: fakeServer().transport });
  expect(pendingCount()).toBe(0);

  resetSync();
  expect(pendingCount()).toBe(2);
  expect(row<ProjectRow>("projects", p.id)?.updatedAt).toBe(p.updatedAt);
  expect(getMeta("sync.since")).toBeUndefined();
});

test("only one sync runs at a time, and a crashed one doesn't block forever", async () => {
  setMeta("sync.lock", new Date().toISOString());
  await expect(syncNow({ transport: fakeServer().transport })).rejects.toBeInstanceOf(SyncBusyError);

  setMeta("sync.lock", new Date(Date.now() - 5 * 60_000).toISOString()); // left behind by a crash
  await syncNow({ transport: fakeServer().transport });
  expect(getMeta("sync.lock")).toBeUndefined(); // released
});

test("a pulled timer that clashes with the running local one is settled the way the server would", () => {
  db().insert(projects).values({ id: "p", name: "P", number: 1, serverSeq: 2 }).run();
  const local = insertRow(entries, { projectId: "p", startedAt: at(10) }); // running here
  applyPulled(
    [
      {
        table: "entry",
        row: wireEntry({ id: "remote", projectId: "p", startedAt: at(60), endedAt: null, serverSeq: 9 }),
      },
    ],
    at(100),
  );

  const running = db().select().from(entries).where(isNull(entries.endedAt)).all();
  expect(running.map((e) => e.id)).toEqual(["remote"]); // the later start wins
  const ended = row<EntryRow>("entries", local.id);
  expect([ended?.endedAt, ended?.serverSeq]).toEqual([at(60), null]); // and the other is ended here, to be pushed
});

test("syncing tells you when a later timer on another device ended the one running here", async () => {
  db().insert(projects).values({ id: "p", name: "P", number: 1, serverSeq: 2 }).run();
  const mine = insertRow(entries, { projectId: "p", startedAt: at(10), description: "mine" });
  expect(mine.serverSeq).toBeNull();
  const changes: Change[] = [
    {
      table: "entry",
      row: wireEntry({ id: "theirs", projectId: "p", startedAt: at(60), endedAt: null, serverSeq: 9 }),
    },
  ];
  const summary = await syncNow({
    transport: fakeServer({
      changes,
      onPush: async (sent) => ({
        results: sent.map((x) => ({ status: "accepted" as const, id: x.id, row: { ...x, serverSeq: 8 } })),
      }),
    }).transport,
  });
  expect(summary.notes.join(" ")).toContain("ended here");
  expect(row<EntryRow>("entries", mine.id)?.endedAt).toBe(at(60));
});

test("status reports the sync state", async () => {
  expect(statusSnapshot().sync).toEqual({ linked: false, lastSyncedAt: null, pending: 0 });
  await syncNow({ transport: fakeServer().transport });
  insertRow(projects, { name: "Not yet pushed" });
  const { sync } = statusSnapshot();
  expect([sync.linked, sync.pending]).toEqual([true, 1]);
  expect(sync.lastSyncedAt).not.toBeNull();
  expect(TrackError).toBeDefined();
});
