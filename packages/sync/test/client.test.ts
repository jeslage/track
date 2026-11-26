import { describe, expect, test } from "bun:test";
import {
  applyPull,
  applyPushResult,
  type Change,
  canSee,
  isDirty,
  type PushResult,
  pagePull,
  planPush,
  type SyncActor,
} from "../src";
import { at, client, entry, project, running } from "./helpers";

const actor: SyncActor = { userId: "u1", orgId: "o1" };
const now = at(120);
const entryChange = (row: ReturnType<typeof entry>): Change => ({ table: "entry", row });

describe("what a user may pull", () => {
  test("the organization's clients and projects, but not another organization's", () => {
    expect(canSee(actor, { table: "client", row: client() })).toBe(true);
    expect(canSee(actor, { table: "project", row: project() })).toBe(true);
    expect(canSee(actor, { table: "client", row: client({ orgId: "o2" }) })).toBe(false);
    expect(canSee(actor, { table: "project", row: project({ orgId: null }) })).toBe(false);
  });

  test("only their own entries, unless they may read everyone's", () => {
    const mine = entryChange(entry({ userId: "u1" }));
    const theirs = entryChange(entry({ userId: "u2" }));
    expect([canSee(actor, mine), canSee(actor, theirs)]).toEqual([true, false]);
    expect(canSee(actor, theirs, { readAll: true })).toBe(true);
    expect(canSee(actor, entryChange(entry({ userId: "u2", orgId: "o2" })), { readAll: true })).toBe(false);
  });

  test("a single-user server without organizations: null matches null", () => {
    const solo: SyncActor = { userId: "u1", orgId: null };
    expect(canSee(solo, { table: "project", row: project({ orgId: null }) })).toBe(true);
    expect(canSee(solo, entryChange(entry({ userId: "u1", orgId: null })))).toBe(true);
  });
});

describe("pagePull", () => {
  const rows = [5, 2, 9, 7].map((serverSeq) => entryChange(entry({ serverSeq })));
  const seqs = (page: ReturnType<typeof pagePull>) => page.changes.map((c) => c.row.serverSeq);

  test("returns changes after the cursor, oldest first, with the new cursor", () => {
    const page = pagePull(rows, 2, 10);
    expect(seqs(page)).toEqual([5, 7, 9]);
    expect([page.nextSince, page.hasMore]).toEqual([9, false]);
  });

  test("pages through with a limit, and the cursor moves to the last row sent", () => {
    const first = pagePull(rows, 0, 2);
    expect(seqs(first)).toEqual([2, 5]);
    expect([first.nextSince, first.hasMore]).toEqual([5, true]);
    const second = pagePull(rows, first.nextSince, 2);
    expect(seqs(second)).toEqual([7, 9]);
    expect([second.nextSince, second.hasMore]).toEqual([9, false]);
  });

  test("nothing new keeps the cursor; rows the server hasn't numbered are never sent", () => {
    expect(pagePull(rows, 9, 10)).toEqual({ changes: [], nextSince: 9, hasMore: false });
    expect(pagePull([entryChange(entry({ serverSeq: null }))], 0, 10).changes).toEqual([]);
  });
});

describe("what to push", () => {
  const synced = project({ id: "p-synced", serverSeq: 4 });
  const unsynced = project({ id: "p-local", serverSeq: null });

  test("a row is dirty until the server has numbered it", () => {
    expect(isDirty(entry({ serverSeq: null }))).toBe(true);
    expect(isDirty(entry({ serverSeq: 3 }))).toBe(false);
  });

  test("only dirty entries are pushed, in their order, in batches", () => {
    const [a, b, c] = [
      entry({ projectId: synced.id }),
      entry({ projectId: synced.id }),
      entry({ projectId: synced.id }),
    ];
    const clean = entry({ projectId: synced.id, serverSeq: 9 });
    const plan = planPush({ entries: [a, clean, b, c], projects: [synced] }, { batchSize: 2 });
    expect(plan.batches).toEqual([[a, b], [c]]);
    expect(plan.blocked).toEqual([]);
  });

  test("an entry on a project the server doesn't have yet is held back, not sent to fail", () => {
    const blockedOnLocal = entry({ projectId: unsynced.id });
    const blockedOnMissing = entry({ projectId: "nowhere" });
    const ok = entry({ projectId: synced.id });
    const plan = planPush({ entries: [blockedOnLocal, ok, blockedOnMissing], projects: [synced, unsynced] });
    expect(plan.batches).toEqual([[ok]]);
    expect(plan.blocked).toEqual([
      { id: blockedOnLocal.id, reason: "project_not_synced" },
      { id: blockedOnMissing.id, reason: "project_not_synced" },
    ]);
  });

  test("nothing to push gives no batches", () => {
    expect(planPush({ entries: [], projects: [] })).toEqual({ batches: [], blocked: [] });
  });
});

describe("applying the answer to a push", () => {
  const sent = entry({ updatedAt: at(40) });
  const stored = { ...sent, userId: "u1", serverSeq: 12 };
  const accepted: PushResult = { status: "accepted", id: sent.id, row: stored };

  test("the server's row replaces the local one, which makes it clean", () => {
    const r = applyPushResult({ local: sent, sent, result: accepted });
    expect(r).toEqual({ action: "write", row: stored });
  });

  test("a local edit made while the push was in flight is kept and pushed again", () => {
    const edited = { ...sent, description: "typed meanwhile", updatedAt: at(45) };
    expect(applyPushResult({ local: edited, sent, result: accepted })).toEqual({ action: "keep_dirty" });
  });

  test("a rewritten row (the server changed it) is adopted too", () => {
    const rewritten: PushResult = {
      status: "rewritten",
      id: sent.id,
      row: { ...stored, endedAt: at(50) },
      notes: ["ended_by_newer_timer"],
    };
    expect(applyPushResult({ local: sent, sent, result: rewritten })).toEqual({
      action: "write",
      row: { ...stored, endedAt: at(50) },
    });
  });

  test("a rejection leaves the row dirty and says why", () => {
    const rejected: PushResult = { status: "rejected", id: sent.id, reason: "missing_parent" };
    expect(applyPushResult({ local: sent, sent, result: rejected })).toEqual({
      action: "rejected",
      reason: "missing_parent",
    });
  });
});

describe("applying a pulled change", () => {
  const pull = (
    local: ReturnType<typeof entry> | undefined,
    remote: ReturnType<typeof entry>,
    localRunning?: ReturnType<typeof entry>,
  ) => applyPull({ local, remote: entryChange(remote), localRunning, now });

  test("an unknown row is added", () => {
    const remote = entry({ serverSeq: 5 });
    expect(pull(undefined, remote)).toEqual({ action: "write", change: entryChange(remote), extra: [] });
  });

  test("a row the client already has at that version or newer is skipped, so replays and reordering are harmless", () => {
    const local = entry({ serverSeq: 5 });
    expect(pull(local, { ...local, description: "x" }).action).toBe("skip");
    expect(pull({ ...local, serverSeq: 6 }, { ...local, serverSeq: 5, description: "x" }).action).toBe("skip");
  });

  test("a newer server version replaces a clean local row", () => {
    const local = entry({ serverSeq: 5, description: "old" });
    const remote = { ...local, serverSeq: 8, description: "new", updatedAt: at(60) };
    expect(pull(local, remote)).toEqual({ action: "write", change: entryChange(remote), extra: [] });
  });

  test("a dirty local entry is kept when it is newer (it is pushed next), and replaced when the server's is newer", () => {
    const dirtyNewer = entry({ serverSeq: null, updatedAt: at(50), description: "mine" });
    const remoteOlder = { ...dirtyNewer, serverSeq: 8, updatedAt: at(40), description: "theirs" };
    expect(pull(dirtyNewer, remoteOlder).action).toBe("skip");

    const dirtyOlder = { ...dirtyNewer, updatedAt: at(30) };
    expect(pull(dirtyOlder, remoteOlder).action).toBe("write");
  });

  test("a clean client or project follows the server; an unpushed edit that is newer is kept, an older one is replaced", () => {
    const remote = project({ id: "p9", serverSeq: 3, name: "server", updatedAt: at(50) });
    const change = { table: "project" as const, row: remote };
    const clean = project({ id: "p9", serverSeq: 2, name: "old", updatedAt: at(10) });
    expect(applyPull({ local: clean, remote: change, now })).toEqual({ action: "write", change, extra: [] });

    const newerEdit = project({ id: "p9", serverSeq: null, name: "local edit", updatedAt: at(90) });
    expect(applyPull({ local: newerEdit, remote: change, now }).action).toBe("skip"); // pushed next, not lost
    const olderEdit = { ...newerEdit, updatedAt: at(20) };
    expect(applyPull({ local: olderEdit, remote: change, now }).action).toBe("write");
  });

  test("a pulled running timer that started later ends the local one (which then needs pushing)", () => {
    const local = running({ id: "local", startedAt: at(10), serverSeq: 2 });
    const remote = running({ id: "remote", startedAt: at(60), serverSeq: 9 });
    const r = pull(undefined, remote, local);
    expect(r).toEqual({
      action: "write",
      change: entryChange(remote),
      extra: [{ ...local, endedAt: at(60), updatedAt: now, serverSeq: null }],
    });
  });

  test("a pulled running timer that started earlier than the local one arrives already ended, and is pushed that way", () => {
    const local = running({ id: "local", startedAt: at(60), serverSeq: null });
    const remote = running({ id: "remote", startedAt: at(10), serverSeq: 9 });
    const r = pull(undefined, remote, local);
    expect(r).toEqual({
      action: "write",
      change: entryChange({ ...remote, endedAt: at(60), updatedAt: now, serverSeq: null }),
      extra: [],
    });
  });

  test("no clash when the pulled entry is the running one itself, or isn't running", () => {
    const local = running({ id: "same", startedAt: at(10), serverSeq: 2 });
    const update = { ...local, description: "x", serverSeq: 3, updatedAt: at(20) };
    expect(pull(local, update)).toEqual({ action: "write", change: entryChange(update), extra: [] });
    const finished = entry({ serverSeq: 9 });
    expect(pull(undefined, finished, local)).toEqual({ action: "write", change: entryChange(finished), extra: [] });
  });
});
