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
