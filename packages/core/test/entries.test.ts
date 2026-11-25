import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { runningEntry, startEntry, stopEntry } = await import("../src/entries");
const { createProject } = await import("../src/projects");

test("only one entry can run at a time", () => {
  const p = createProject({ name: "A" });
  const first = startEntry({ projectId: p.id, startedAt: new Date() });
  expect(() => startEntry({ projectId: p.id, startedAt: new Date() })).toThrow();
  expect(runningEntry()?.id).toBe(first.id);
  stopEntry(first.id, new Date());
  expect(runningEntry()).toBeUndefined();
  startEntry({ projectId: p.id, startedAt: new Date() });
});

test("manual entries are finished, and old running timers count as forgotten", async () => {
  const { addEntry, isForgotten } = await import("../src/entries");
  const p = createProject({ name: "M" });
  const leftover = runningEntry(); // earlier tests may leave a timer running
  if (leftover) stopEntry(leftover.id, new Date());
  const e = addEntry({ projectId: p.id, startedAt: new Date(Date.now() - 3_600_000), endedAt: new Date() });
  expect(e.source).toBe("manual");
  expect(e.endedAt).not.toBeNull();

  const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
  expect(isForgotten({ startedAt: hoursAgo(11), endedAt: null })).toBe(true);
  expect(isForgotten({ startedAt: hoursAgo(2), endedAt: null })).toBe(false);
  expect(isForgotten({ startedAt: hoursAgo(20), endedAt: hoursAgo(19) })).toBe(false);
});

test("stopping a timer below the threshold discards it, longer ones are kept", async () => {
  const { finishEntry, getEntry, minEntryMs } = await import("../src/entries");
  const p = createProject({ name: "Short" });
  const t0 = Date.now() - 3_600_000;
  const leftover = runningEntry(); // earlier tests may leave a timer running
  if (leftover) stopEntry(leftover.id, new Date());

  const short = startEntry({ projectId: p.id, startedAt: new Date(t0) });
  const a = finishEntry(short.id, new Date(t0 + 10_000));
  expect(a.discarded).toBe(true);
  expect(getEntry(short.id)).toBeUndefined();
  expect(runningEntry()).toBeUndefined();

  const long = startEntry({ projectId: p.id, startedAt: new Date(t0) });
  const b = finishEntry(long.id, new Date(t0 + 60_000));
  expect(b.discarded).toBe(false);
  expect(getEntry(long.id)).toBeDefined();

  process.env.TRACK_MIN_SECONDS = "0";
  expect(minEntryMs()).toBe(0);
  const tiny = startEntry({ projectId: p.id, startedAt: new Date(t0) });
  expect(finishEntry(tiny.id, new Date(t0 + 1_000)).discarded).toBe(false);
  delete process.env.TRACK_MIN_SECONDS;
});

test("entries are validated: project, order, future, overlap, tags", async () => {
  const { addEntry, getEntry, updateEntry, deleteEntry } = await import("../src/entries");
  const { TrackError, normalizeTags } = await import("../src/errors");
  const { updateProject } = await import("../src/projects");
  const leftover = runningEntry();
  if (leftover) stopEntry(leftover.id, new Date());
  const p = createProject({ name: "Valid" });
  const hour = 3_600_000;
  const ago = (h: number) => new Date(Date.now() - h * hour);

  expect(normalizeTags(" a, b ,a,,")).toEqual(["a", "b"]);

  expect(() => startEntry({ projectId: "nope", startedAt: new Date() })).toThrow(TrackError);
  expect(() => addEntry({ projectId: p.id, startedAt: ago(1), endedAt: ago(2) })).toThrow("before the start");
  expect(() => addEntry({ projectId: p.id, startedAt: ago(1), endedAt: new Date(Date.now() + hour) })).toThrow(
    "future",
  );

  const e = addEntry({ projectId: p.id, startedAt: ago(3), endedAt: ago(2), tags: ["x", "x", " y "] });
  expect(e.tags).toEqual(["x", "y"]);
  expect(() => updateEntry(e.id, { startedAt: ago(1).toISOString() })).toThrow("before the start");
  expect(updateEntry(e.id, { description: "ok" }).description).toBe("ok");

  const running = startEntry({ projectId: p.id, startedAt: ago(0.5) });
  expect(() => startEntry({ projectId: p.id, startedAt: new Date() })).toThrow("Already tracking");
  expect(() => addEntry({ projectId: p.id, startedAt: ago(1), endedAt: ago(0.25) })).toThrow("overlaps");
  expect(() => updateEntry(running.id, { endedAt: new Date().toISOString() })).toThrow("still running");
  stopEntry(running.id, new Date());

  const other = createProject({ name: "Archived" });
  updateProject(other.id, { archived: new Date().toISOString() });
  expect(() => updateEntry(e.id, { projectId: other.id })).toThrow("archived");
  expect(() => startEntry({ projectId: other.id, startedAt: new Date() })).toThrow("archived");

  deleteEntry(e.id);
  expect(getEntry(e.id)).toBeUndefined();
  expect(() => updateEntry(e.id, { description: "gone" })).toThrow("doesn't exist");
});

test("switching stops the running timer and starts the next, all or nothing", async () => {
  const { switchEntry, getEntry } = await import("../src/entries");
  const { updateProject } = await import("../src/projects");
  const leftover = runningEntry();
  if (leftover) stopEntry(leftover.id, new Date());
  const a = createProject({ name: "Sw A" });
  const b = createProject({ name: "Sw B" });
  const archived = createProject({ name: "Sw Archived" });
  updateProject(archived.id, { archived: new Date().toISOString() });
  const hour = 3_600_000;

  // nothing running: just starts
  const first = switchEntry({ projectId: a.id, startedAt: new Date(Date.now() - 2 * hour) });
  expect(first.stopped).toBeUndefined();

  // a refused start leaves the running timer alone
  expect(() => switchEntry({ projectId: archived.id, startedAt: new Date() })).toThrow("archived");
  expect(runningEntry()?.id).toBe(first.started.id);

  // stop time must lie between start and now
  expect(() =>
    switchEntry({ projectId: b.id, startedAt: new Date(), stopAt: new Date(Date.now() - 3 * hour) }),
  ).toThrow("before the start");
  expect(runningEntry()?.id).toBe(first.started.id);

  const stopAt = new Date(Date.now() - hour);
  const next = switchEntry({ projectId: b.id, startedAt: new Date(), stopAt });
  expect(next.stopped?.discarded).toBe(false);
  expect(getEntry(first.started.id)?.endedAt).toBe(stopAt.toISOString());
  expect(runningEntry()?.id).toBe(next.started.id);
  expect(() => stopEntry(next.started.id, new Date(Date.now() + hour))).toThrow("future");
  stopEntry(next.started.id, new Date());
  expect(() => stopEntry(next.started.id, new Date())).toThrow("already stopped");
});

test("a deleted entry can be restored, a running one only while nothing else runs", async () => {
  const { addEntry, deleteEntry, getEntry, restoreEntry } = await import("../src/entries");
  const leftover = runningEntry();
  if (leftover) stopEntry(leftover.id, new Date());
  const p = createProject({ name: "Restore" });
  const hour = 3_600_000;

  const done = addEntry({
    projectId: p.id,
    startedAt: new Date(Date.now() - 3 * hour),
    endedAt: new Date(Date.now() - 2 * hour),
  });
  deleteEntry(done.id);
  expect(getEntry(done.id)).toBeUndefined();
  expect(restoreEntry(done.id).deletedAt).toBeNull();
  expect(getEntry(done.id)).toBeDefined();
  expect(restoreEntry(done.id).id).toBe(done.id); // already there: no-op

  const first = startEntry({ projectId: p.id, startedAt: new Date(Date.now() - hour) });
  deleteEntry(first.id);
  startEntry({ projectId: p.id, startedAt: new Date() });
  expect(() => restoreEntry(first.id)).toThrow("Can't restore");
  expect(() => restoreEntry("nope")).toThrow("doesn't exist");
});

test("statusSnapshot reports the running timer; projectsByRecency orders by last use", async () => {
  const { statusSnapshot, projectsByRecency } = await import("../src/status");
  const { finishEntry } = await import("../src/entries");
  const leftover = runningEntry();
  if (leftover) stopEntry(leftover.id, new Date());
  expect(statusSnapshot().running).toBeNull();

  const old = createProject({ name: "RecencyOld" });
  const fresh = createProject({ name: "RecencyFresh" });
  const unused = createProject({ name: "RecencyAUnused" });
  const t = Date.now() - 4 * 3_600_000;
  const a = startEntry({ projectId: old.id, startedAt: new Date(t) });
  finishEntry(a.id, new Date(t + 3_600_000));
  const b = startEntry({ projectId: fresh.id, startedAt: new Date(t + 2 * 3_600_000), description: "x" });

  const snap = statusSnapshot();
  expect(snap.running?.project).toBe("RecencyFresh");
  expect(snap.running?.description).toBe("x");
  expect(snap.running?.forgotten).toBe(false);
  expect(snap.todayMs).toBeGreaterThanOrEqual(0);

  const order = projectsByRecency().map((p) => p.id);
  expect(order.indexOf(fresh.id)).toBeLessThan(order.indexOf(old.id));
  expect(order.indexOf(old.id)).toBeLessThan(order.indexOf(unused.id));
  stopEntry(b.id, new Date());
});
