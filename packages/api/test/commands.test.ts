import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { LOCAL_ACTOR, TrackError, createProject } = await import("@track/core");
const timer = await import("../src/commands/timer");
const entries = await import("../src/commands/entries");
const { getEntries } = await import("../src/queries");

const ctx = { actor: LOCAL_ACTOR, zone: "Europe/Berlin" };
const codeOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    if (e instanceof TrackError) return { code: e.code, params: e.params };
    throw e;
  }
};

test("commands return data, and user mistakes carry a code and params", () => {
  createProject({ name: "Site" });
  expect(codeOf(() => timer.startTimer({ project: "Nope", description: "" }, ctx))).toEqual({
    code: "timer.noProject",
    params: { ref: "Nope" },
  });
  expect(codeOf(() => timer.stopTimer({ id: "x", at: "" }, ctx))?.code).toBe("timer.notRunning");
  expect(codeOf(() => timer.resumeLastTimer({}, ctx))?.code).toBe("timer.nothingToResume");
});

test("start, describe, switch and stop a timer", () => {
  createProject({ name: "Other" });
  expect(timer.startTimer({ project: "Site", description: "" }, ctx).project).toMatch(/Site/);
  const running = getEntries(LOCAL_ACTOR).find((e) => e.running);
  if (!running) throw new Error("no running timer");
  expect(timer.setTimerDescription({ id: running.id, description: "work" }, ctx).changed).toBe(true);
  expect(timer.setTimerDescription({ id: running.id, description: "work" }, ctx).changed).toBe(false);
  const switched = timer.switchTimer({ project: "Other", description: "", at: "" }, ctx);
  expect(switched.project).toMatch(/Other/);
  // Stopped within a second: below the minimum, so it is discarded, not kept.
  expect(switched.stopped).toMatchObject({ discarded: true });
  const next = getEntries(LOCAL_ACTOR).find((e) => e.running);
  expect(next?.project).toBe("Other");
  expect(timer.stopTimer({ id: next?.id ?? "", at: "" }, ctx).discarded).toBe(true);
});

test("entries: add, edit only what changed, delete and restore", () => {
  const added = entries.addEntry(
    { project: "Site", description: "a", start: "2026-01-05T09:00", end: "2026-01-05T10:30" },
    ctx,
  );
  expect(added.durationMs).toBe(90 * 60_000);
  const e = getEntries(LOCAL_ACTOR).find((x) => x.description === "a");
  if (!e) throw new Error("entry missing");
  const same = { id: e.id, project: "Site", description: "a", start: "2026-01-05T09:00", end: "2026-01-05T10:30" };
  expect(entries.editEntry(same, ctx).changed).toBe(false);
  expect(entries.editEntry({ ...same, description: "b" }, ctx).changed).toBe(true);
  expect(entries.deleteEntry({ id: e.id }, ctx).durationMs).toBe(90 * 60_000);
  expect(codeOf(() => entries.deleteEntry({ id: e.id }, ctx))?.code).toBe("entry.notFound");
  expect(entries.restoreEntry({ id: e.id }, ctx).durationMs).toBe(90 * 60_000);
});
