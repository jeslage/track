import { describe, expect, test } from "bun:test";
import {
  applyPull,
  applyPushResult,
  type Change,
  canSee,
  type EntryRow,
  isDirty,
  isRunning,
  type ProjectRow,
  type PushResult,
  pagePull,
  planPush,
  pushStatus,
  resolveEntryPush,
  type SyncActor,
} from "../src";
import { at, entry, project, running } from "./helpers";

// A whole sync, in memory: a server and devices wired together only through the pure functions of this package (the
// real server adds HTTP and SQLite around the same calls). Small pages force the cursor logic to run.

const actor: SyncActor = { userId: "u1", orgId: "o1" };
const PAGE = 2;

class Server {
  entries = new Map<string, EntryRow>();
  projects = new Map<string, ProjectRow>();
  seq = 0;
  now = at(500);

  private store(row: EntryRow): EntryRow {
    const stored = { ...row, serverSeq: ++this.seq };
    this.entries.set(stored.id, stored);
    return stored;
  }

  addProject(p: ProjectRow) {
    this.projects.set(p.id, { ...p, serverSeq: ++this.seq });
  }

  push(entries: EntryRow[]): PushResult[] {
    return entries.map((incoming) => {
      const stored = this.entries.get(incoming.id);
      const otherRunning = [...this.entries.values()].find(
        (e) => isRunning(e) && e.userId === actor.userId && e.id !== incoming.id,
      );
      const d = resolveEntryPush({
        incoming,
        stored,
        actor,
        parentKnown: this.projects.has(incoming.projectId),
        otherRunning,
        now: this.now,
      });
      const status = pushStatus(d);
      if (d.kind === "reject") return { status: "rejected", id: incoming.id, reason: d.reason };
      if (d.kind === "keep" || d.kind === "noop")
        return { status: status as "accepted" | "rewritten", id: incoming.id, row: d.stored, notes: [] };
      for (const other of d.also) this.store(other);
      const row = this.store(d.row);
      return { status: status as "accepted" | "rewritten", id: incoming.id, row, notes: d.notes };
    });
  }

  pull(since: number) {
    const all: Change[] = [
      ...[...this.projects.values()].map((row) => ({ table: "project" as const, row })),
      ...[...this.entries.values()].map((row) => ({ table: "entry" as const, row })),
    ].filter((c) => canSee(actor, c));
    return pagePull(all, since, PAGE);
  }
}

class Device {
  entries = new Map<string, EntryRow>();
  projects = new Map<string, ProjectRow>();
  since = 0;
  pushes = 0;
  constructor(readonly name: string) {}

  /** A local change: stamped now, and dirty until the server numbers it. */
  save(row: EntryRow) {
    this.entries.set(row.id, { ...row, serverSeq: null });
  }

  sync(server: Server, now = server.now) {
    const plan = planPush({ entries: [...this.entries.values()], projects: [...this.projects.values()] });
    for (const batch of plan.batches) {
      this.pushes++;
      const results = server.push(batch);
      for (const result of results) {
        const sent = batch.find((e) => e.id === result.id) as EntryRow;
        const applied = applyPushResult({ local: this.entries.get(result.id), sent, result });
        if (applied.action === "write") this.entries.set(result.id, applied.row);
      }
    }
    for (;;) {
      const page = server.pull(this.since);
      for (const remote of page.changes) {
        const local = remote.table === "project" ? this.projects.get(remote.row.id) : this.entries.get(remote.row.id);
        const localRunning = [...this.entries.values()].find((e) => isRunning(e) && e.id !== remote.row.id);
        const applied = applyPull({ local, remote, localRunning, now });
        if (applied.action === "skip") continue;
        if (applied.change.table === "project") this.projects.set(applied.change.row.id, applied.change.row);
        if (applied.change.table === "entry") this.entries.set(applied.change.row.id, applied.change.row);
        for (const extra of applied.extra) this.entries.set(extra.id, extra);
      }
      this.since = page.nextSince;
      if (!page.hasMore) break;
    }
  }

  get running() {
    return [...this.entries.values()].filter(isRunning);
  }
}

/** Syncs everyone twice, in the given order: enough for all the effects of a round to reach everyone. */
function settle(server: Server, devices: Device[]) {
  for (let round = 0; round < 2; round++) for (const d of devices) d.sync(server);
}

const setup = (...names: string[]) => {
  const server = new Server();
  const p = project({ id: "p1" });
  server.addProject(p);
  const devices = names.map((n) => new Device(n));
  for (const d of devices) d.sync(server); // learn the projects
  return { server, devices };
};

/** Every device holds exactly what the server holds. */
function expectConverged(server: Server, devices: Device[]) {
  for (const d of devices) {
    expect([...d.entries.values()].sort((a, b) => a.id.localeCompare(b.id))).toEqual(
      [...server.entries.values()].sort((a, b) => a.id.localeCompare(b.id)),
    );
    expect(d.entries.size).toBe(server.entries.size);
    expect([...d.entries.values()].some(isDirty)).toBe(false);
  }
}

describe("two devices and a server", () => {
  test("an entry made offline on one device reaches the other", () => {
    const {
      server,
      devices: [a, b],
    } = setup("A", "B");
    a.save(entry({ id: "e1", userId: null, orgId: null, description: "offline work" }));
    settle(server, [a, b]);
    expect(b.entries.get("e1")?.description).toBe("offline work");
    expect(b.entries.get("e1")?.userId).toBe("u1"); // stamped by the server
    expectConverged(server, [a, b]);
  });

  test("edits to the same entry on both devices: the later one wins everywhere", () => {
    const {
      server,
      devices: [a, b],
    } = setup("A", "B");
    a.save(entry({ id: "e1", description: "v1", updatedAt: at(10) }));
    settle(server, [a, b]);
    a.save({ ...(a.entries.get("e1") as EntryRow), description: "from A", updatedAt: at(30) });
    b.save({ ...(b.entries.get("e1") as EntryRow), description: "from B", updatedAt: at(40) });
    settle(server, [a, b]);
    expect(a.entries.get("e1")?.description).toBe("from B");
    expectConverged(server, [a, b]);
  });

  test("a delete on one device beats an older edit on the other", () => {
    const {
      server,
      devices: [a, b],
    } = setup("A", "B");
    a.save(entry({ id: "e1", updatedAt: at(10) }));
    settle(server, [a, b]);
    a.save({ ...(a.entries.get("e1") as EntryRow), deletedAt: at(50), updatedAt: at(50) });
    b.save({ ...(b.entries.get("e1") as EntryRow), description: "late edit of old state", updatedAt: at(40) });
    settle(server, [a, b]);
    expect(b.entries.get("e1")?.deletedAt).toBe(at(50));
    expectConverged(server, [a, b]);
  });

  for (const order of ["A then B", "B then A"] as const) {
    test(`timers started on both devices while offline: the later start wins, whichever syncs first (${order})`, () => {
      const {
        server,
        devices: [a, b],
      } = setup("A", "B");
      a.save(running({ id: "a", startedAt: at(10), updatedAt: at(10), userId: null, orgId: null }));
      b.save(running({ id: "b", startedAt: at(20), updatedAt: at(20), userId: null, orgId: null }));
      settle(server, order === "A then B" ? [a, b] : [b, a]);

      for (const d of [a, b]) {
        expect(d.running.map((e) => e.id)).toEqual(["b"]);
        expect(d.entries.get("a")?.endedAt).toBe(at(20)); // ended when the later one started
      }
      expectConverged(server, [a, b]);
    });
  }

  test("pushing the same thing twice (a lost response) changes nothing", () => {
    const {
      server,
      devices: [a],
    } = setup("A");
    a.save(entry({ id: "e1" }));
    const batch = [...a.entries.values()];
    const first = server.push(batch);
    const seqAfterFirst = server.seq;
    const second = server.push(batch); // the client never got the first answer and sends it again
    expect(server.seq).toBe(seqAfterFirst); // nothing was written
    expect(second.map((r) => r.status)).toEqual(["accepted"]);
    expect(first[0].status).toBe("accepted");
    a.sync(server);
    expectConverged(server, [a]);
  });

  test("a sync with nothing to do pushes nothing and moves nothing", () => {
    const {
      server,
      devices: [a, b],
    } = setup("A", "B");
    a.save(entry({ id: "e1" }));
    settle(server, [a, b]);
    const [seq, pushes] = [server.seq, a.pushes];
    settle(server, [a, b]);
    expect([server.seq, a.pushes]).toEqual([seq, pushes]);
  });

  test("many entries page through a small page size and still converge", () => {
    const {
      server,
      devices: [a, b],
    } = setup("A", "B");
    for (let i = 0; i < 7; i++)
      a.save(entry({ id: `bulk${i}`, startedAt: at(i), endedAt: at(i + 1), updatedAt: at(i + 1) }));
    settle(server, [a, b]);
    expect(b.entries.size).toBe(7);
    expectConverged(server, [a, b]);
  });

  test("an entry on a project the server doesn't have stays local and dirty, and says why", () => {
    const {
      server,
      devices: [a],
    } = setup("A");
    a.projects.set("p-local", project({ id: "p-local", serverSeq: null }));
    a.save(entry({ id: "stuck", projectId: "p-local" }));
    a.sync(server);
    expect(server.entries.has("stuck")).toBe(false);
    expect(a.entries.get("stuck")?.serverSeq).toBeNull();
    expect(planPush({ entries: [...a.entries.values()], projects: [...a.projects.values()] }).blocked).toEqual([
      { id: "stuck", reason: "project_not_synced" },
    ]);
  });
});
