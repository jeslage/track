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
