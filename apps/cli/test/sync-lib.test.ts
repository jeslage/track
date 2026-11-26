import { expect, test } from "bun:test";
import type { SyncSummary } from "@track/core";
import { isWrite } from "../src/lib/autosync";
import { ago, describeSummary } from "../src/lib/sync";

const summary = (over: Partial<SyncSummary> = {}): SyncSummary => ({
  catalog: { clients: 0, projects: 0, matched: 0 },
  pushed: { accepted: 0, rewritten: 0, rejected: [], keptDirty: 0 },
  blocked: 0,
  pulled: { applied: 0, skipped: 0 },
  notes: [],
  ...over,
});

test("a sync that did nothing says nothing, one that did says what in words", () => {
  expect(describeSummary(summary())).toEqual([]);
  expect(
    describeSummary(
      summary({
        catalog: { clients: 1, projects: 2, matched: 1 },
        pushed: { accepted: 3, rewritten: 1, rejected: [{ id: "abcdef123456", reason: "forbidden" }], keptDirty: 1 },
        blocked: 1,
        pulled: { applied: 5, skipped: 9 },
        notes: ["A timer was ended."],
      }),
    ),
  ).toEqual([
    "↑ 1 client and 2 projects (1 matched to ones the server already had)",
    "↑ 4 entries",
    "↓ 5 changes",
    "! 1 entry held back: the project isn't on the server yet",
    "! an entry was rejected by the server (forbidden): abcdef12",
    "1 entry changed while syncing, sent next time",
    "! A timer was ended.",
  ]);
  expect(describeSummary(summary({ pushed: { accepted: 1, rewritten: 0, rejected: [], keptDirty: 0 } }))).toEqual([
    "↑ 1 entry",
  ]);
});

test("ago", () => {
  const now = new Date("2026-01-10T12:00:00Z");
  expect(ago(null, now)).toBe("never");
  expect(ago("2026-01-10T11:59:40Z", now)).toBe("just now");
  expect(ago("2026-01-10T11:55:00Z", now)).toBe("5m ago");
  expect(ago("2026-01-10T09:00:00Z", now)).toBe("3h ago");
  expect(ago("2026-01-08T12:00:00Z", now)).toBe("2d ago");
});

test("only commands that change data trigger a background sync", () => {
  for (const argv of [
    ["start", "-p", "A"],
    ["stop"],
    ["switch"],
    ["add", "1h"],
    ["rm", "x"],
    ["edit"],
    ["project", "add", "X"],
    ["client", "remove", "Y"],
    ["start", "--json", "-p", "A"],
  ])
    expect(isWrite(argv)).toBe(true);
  for (const argv of [
    [],
    ["status"],
    ["log", "--week"],
    ["sync"],
    ["login"],
    ["project", "list"],
    ["project", "link"],
    ["client", "list"],
    ["--help"],
    ["project"],
  ])
    expect(isWrite(argv)).toBe(false);
});
