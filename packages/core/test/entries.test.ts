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
  const t0 = Date.now();
  const leftover = runningEntry(); // earlier tests may leave a timer running
  if (leftover) stopEntry(leftover.id, new Date(t0));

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
