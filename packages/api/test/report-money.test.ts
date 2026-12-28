import { beforeAll, expect, mock, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
mock.module("server-only", () => ({}));

const core = await import("@track/core");
beforeAll(() => core.requireExplicitActors(false)); // another test file may have switched strict mode on
const { getReport } = await import("../src/queries");
const ZONE = "Europe/Berlin"; // every date below is mid-month, so the zone can't move an entry between months

const at = (day: number, hh: number, mm = 0) => new Date(Date.UTC(2026, 10, day, hh, mm));
const track = (projectId: string, from: Date, to: Date) =>
  core.addEntry({ projectId, startedAt: from, endedAt: to, description: "work" });

test("a report adds up billed time at the project's rate, else the client's, per currency", () => {
  const acme = core.createClient({ name: "Acme", code: "AC", currency: "EUR", rateCents: 9000 });
  const globex = core.createClient({ name: "Globex", code: "GX", currency: "USD", rateCents: 5000 });
  const site = core.createProject({ name: "Site", clientId: acme.id }); // the client's 90/h
  const app = core.createProject({ name: "App", clientId: acme.id, rateCents: 12000 }); // its own 120/h
  const intern = core.createProject({ name: "Internal", clientId: acme.id, billable: false });
  const dash = core.createProject({ name: "Dash", clientId: globex.id }); // 50 USD/h
  track(site.id, at(10, 8), at(10, 9, 30)); // 1.5h -> 135.00
  track(site.id, at(11, 8), at(11, 8, 20)); // 20 min, together 1h50 -> 165.00
  track(app.id, at(12, 8), at(12, 10)); // 2h -> 240.00
  track(intern.id, at(13, 8), at(13, 12)); // 4h, not billed
  track(dash.id, at(14, 8), at(14, 9)); // 1h -> 50.00 USD

  const report = getReport(core.LOCAL_ACTOR, { client: "all", month: "2026-11" }, ZONE, at(28, 12));
  if (!report) throw new Error("no report");
  const row = (name: string) => report.projects.find((p) => p.name === name);
  expect(row("Site")).toMatchObject({
    billableMs: 110 * 60_000,
    amountCents: 16500,
    rate: { cents: 9000, currency: "EUR" },
  });
  expect(row("App")).toMatchObject({ billableMs: 120 * 60_000, amountCents: 24000 });
  expect(row("Internal")).toMatchObject({ billableMs: 0, amountCents: 0 }); // has a rate, isn't billed
  expect(row("Dash")).toMatchObject({ amountCents: 5000, rate: { currency: "USD" } });
  expect(report.amounts).toEqual([
    { currency: "EUR", cents: 40500 },
    { currency: "USD", cents: 5000 },
  ]);
  expect(report.billableMs).toBe((110 + 120 + 60) * 60_000);
  expect(report.totalMs).toBe((110 + 120 + 240 + 60) * 60_000);
});

test("without any rate a report has no money", () => {
  const plain = core.createClient({ name: "Plain", code: "PL" });
  const p = core.createProject({ name: "Docs", clientId: plain.id });
  track(p.id, at(15, 8), at(15, 9));
  const report = getReport(core.LOCAL_ACTOR, { client: "PL", month: "2026-11" }, ZONE, at(28, 12));
  expect(report?.amounts).toEqual([]);
  expect(report?.projects[0]).toMatchObject({ rate: null, amountCents: null, billableMs: 0 });
});
