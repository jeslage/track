import { describe, expect, test } from "bun:test";
import { type PushDecision, pushStatus, resolveEntryPush, resolveRunning, type SyncActor } from "../src";
import { at, entry, running } from "./helpers";

const actor: SyncActor = { userId: "u1", orgId: "o1" };
const now = at(120);

type Input = Parameters<typeof resolveEntryPush>[0];
const push = (incoming: Input["incoming"], rest: Partial<Omit<Input, "incoming">> = {}) =>
  resolveEntryPush({ incoming, stored: undefined, actor, parentKnown: true, otherRunning: undefined, now, ...rest });

/** The row a "write" decision stores; fails the test for any other decision. */
function written(decision: PushDecision) {
  if (decision.kind !== "write") throw new Error(`expected a write, got ${decision.kind}`);
  return decision;
}

describe("who may push what", () => {
  test("a new entry is accepted and stamped with the actor's user and organization", () => {
    const d = written(push(entry({ userId: null, orgId: null })));
    expect([d.row.userId, d.row.orgId]).toEqual(["u1", "o1"]);
    expect(d.also).toEqual([]);
    expect(pushStatus(d)).toBe("accepted");
  });

  test("an entry that claims another user or organization is forbidden", () => {
    expect(push(entry({ userId: "u2" }))).toEqual({ kind: "reject", reason: "forbidden" });
    expect(push(entry({ orgId: "o2" }))).toEqual({ kind: "reject", reason: "forbidden" });
  });

  test("an existing entry of someone else can't be overwritten, even by claiming to be theirs-or-nobody's", () => {
    const theirs = entry({ userId: "u2", serverSeq: 7 });
    expect(push(entry({ id: theirs.id, userId: null, updatedAt: at(90) }), { stored: theirs })).toEqual({
      kind: "reject",
      reason: "forbidden",
    });
  });

  test("an entry that ends before it starts, or starts in the future, is invalid", () => {
    expect(push(entry({ startedAt: at(60), endedAt: at(30) }))).toEqual({ kind: "reject", reason: "invalid" });
    expect(push(entry({ startedAt: at(120 + 60), endedAt: null }))).toEqual({ kind: "reject", reason: "invalid" });
    expect(push(entry({ startedAt: at(120 + 4), endedAt: null })).kind).toBe("write"); // a few minutes ahead is a clock, not a lie
  });

  test("an entry on a project the server doesn't know is rejected", () => {
    expect(push(entry(), { parentKnown: false })).toEqual({ kind: "reject", reason: "missing_parent" });
  });
});

describe("the same entry arriving again", () => {
  test("a replay changes nothing", () => {
    const stored = entry({ serverSeq: 5, userId: "u1" });
    const d = push({ ...stored, serverSeq: null }, { stored }); // the client doesn't know the seq yet
    expect(d).toEqual({ kind: "noop", stored });
    expect(pushStatus(d)).toBe("accepted");
  });

  test("an older version loses: the server's row is returned", () => {
    const stored = entry({ serverSeq: 5, description: "new", updatedAt: at(50) });
    const d = push({ ...stored, description: "old", updatedAt: at(40), serverSeq: null }, { stored });
    expect(d).toEqual({ kind: "keep", stored });
    expect(pushStatus(d)).toBe("rewritten");
  });

  test("a newer version wins", () => {
    const stored = entry({ serverSeq: 5, description: "old", updatedAt: at(40) });
    const d = written(push({ ...stored, description: "new", updatedAt: at(50), serverSeq: null }, { stored }));
    expect(d.row.description).toBe("new");
    expect(d.row.updatedAt).toBe(at(50)); // the edit keeps the time it was made
  });

  test("at the same time, a delete beats an edit, and otherwise the server keeps its row", () => {
    const live = entry({ serverSeq: 5, updatedAt: at(50) });
    expect(written(push({ ...live, deletedAt: at(50), serverSeq: null }, { stored: live })).row.deletedAt).toBe(at(50));

    const deleted = entry({ serverSeq: 5, updatedAt: at(50), deletedAt: at(50) });
    expect(push({ ...deleted, deletedAt: null, description: "x", serverSeq: null }, { stored: deleted }).kind).toBe(
      "keep",
    );

    expect(push({ ...live, description: "x", serverSeq: null }, { stored: live }).kind).toBe("keep");
  });
});

describe("deletes", () => {
  test("a newer delete beats an older edit", () => {
    const stored = entry({ serverSeq: 5, updatedAt: at(40) });
    const d = written(push({ ...stored, deletedAt: at(50), updatedAt: at(50), serverSeq: null }, { stored }));
    expect(d.row.deletedAt).toBe(at(50));
  });

  test("an older edit can't resurrect a deleted entry", () => {
    const stored = entry({ serverSeq: 5, updatedAt: at(50), deletedAt: at(50) });
    expect(push({ ...stored, deletedAt: null, updatedAt: at(40), serverSeq: null }, { stored }).kind).toBe("keep");
  });

  test("a newer edit restores a deleted entry", () => {
    const stored = entry({ serverSeq: 5, updatedAt: at(50), deletedAt: at(50) });
    const d = written(push({ ...stored, deletedAt: null, updatedAt: at(60), serverSeq: null }, { stored }));
    expect(d.row.deletedAt).toBeNull();
  });
});

describe("clocks", () => {
  test("a time from the future is clamped to now, so a wrong clock can't win every later edit", () => {
    const d = written(push(entry({ updatedAt: at(120 + 60) })));
    expect(d.row.updatedAt).toBe(now);
  });

  test("a few minutes ahead is tolerated", () => {
    const d = written(push(entry({ updatedAt: at(120 + 4) })));
    expect(d.row.updatedAt).toBe(at(124));
  });
});

describe("one running timer per user", () => {
  test("the timer that started later wins, the other ends when it started", () => {
    const other = running({ id: "old", startedAt: at(10), serverSeq: 3 });
    const d = written(push(running({ startedAt: at(60) }), { otherRunning: other }));
    expect(d.row.endedAt).toBeNull();
    expect(d.also).toEqual([{ ...other, endedAt: at(60), updatedAt: now }]);
    expect(pushStatus(d)).toBe("accepted");
  });

  test("an earlier timer arriving late is ended at the start of the one already running", () => {
    const other = running({ id: "new", startedAt: at(60), serverSeq: 3 });
    const d = written(push(running({ startedAt: at(10) }), { otherRunning: other }));
    expect(d.row.endedAt).toBe(at(60));
    expect(d.row.updatedAt).toBe(now);
    expect(d.also).toEqual([]);
    expect(d.notes).toEqual(["ended_by_newer_timer"]);
    expect(pushStatus(d)).toBe("rewritten");
  });

  test("started at the same moment: the one the server already has stays running", () => {
    const other = running({ id: "old", startedAt: at(10), serverSeq: 3 });
    const d = written(push(running({ startedAt: at(10) }), { otherRunning: other }));
    expect(d.row.endedAt).toBe(at(10));
    expect(d.also).toEqual([]);
  });

  test("no conflict for a finished entry, a deleted one, or the running timer itself", () => {
    const other = running({ id: "old", startedAt: at(10), serverSeq: 3 });
    expect(written(push(entry({ startedAt: at(60), endedAt: at(70) }), { otherRunning: other })).also).toEqual([]);
    expect(written(push(running({ startedAt: at(60), deletedAt: at(61) }), { otherRunning: other })).also).toEqual([]);
    const same = written(
      push({ ...other, description: "still going", updatedAt: at(20) }, { otherRunning: other, stored: other }),
    );
    expect([same.also, same.notes]).toEqual([[], []]);
  });
});

describe("resolveRunning", () => {
  test("picks the later start and ends the loser there", () => {
    const a = running({ id: "a", startedAt: at(5) });
    const b = running({ id: "b", startedAt: at(20) });
    const r = resolveRunning({ incoming: a, existing: b, now });
    expect(r.incomingWon).toBe(false);
    expect(r.winner.id).toBe("b");
    expect(r.loser).toEqual({ ...a, endedAt: at(20), updatedAt: now });
  });

  test("an end can't come before the start, and a tie goes to the existing timer", () => {
    const a = running({ id: "a", startedAt: at(20) });
    const b = running({ id: "b", startedAt: at(20) });
    const r = resolveRunning({ incoming: a, existing: b, now });
    expect(r.winner.id).toBe("b");
    expect(r.loser.endedAt).toBe(at(20));
  });
});
