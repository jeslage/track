import { describe, expect, test } from "bun:test";
import { zonedInstant } from "@track/core/pure";
import { colorShares, entryHeight, gapHeight, groupByDay } from "../lib/timeline";

const at = (zone: string, day: string, hm: string) => {
  const [y, m, d] = day.split("-").map(Number);
  const [h, min] = hm.split(":").map(Number);
  return zonedInstant(zone, y, m, d, h, min).toISOString();
};
const entry = (zone: string, day: string, from: string, to: string | null, ms: number) => ({
  startedAt: at(zone, day, from),
  endedAt: to ? at(zone, day, to) : null,
  durationMs: ms,
});
const H = 3_600_000;

describe("groupByDay (Europe/Berlin)", () => {
  const zone = "Europe/Berlin";
  test("groups by day, newest first, with totals", () => {
    const g = groupByDay(
      [
        entry(zone, "2026-11-10", "14:00", "15:00", H),
        entry(zone, "2026-11-10", "09:00", "10:00", H),
        entry(zone, "2026-11-09", "09:00", "11:00", 2 * H),
      ],
      zone,
    );
    expect(g.map((d) => d.day)).toEqual(["2026-11-10", "2026-11-09"]);
    expect(g.map((d) => d.totalMs)).toEqual([2 * H, 2 * H]);
  });
  test("shows a gap of at least 15 minutes, not a shorter one", () => {
    const g = groupByDay(
      [
        entry(zone, "2026-11-10", "14:00", "15:00", H),
        entry(zone, "2026-11-10", "13:50", "13:55", 5 * 60_000),
        entry(zone, "2026-11-10", "09:00", "13:00", 4 * H),
      ],
      zone,
    );
    expect(g[0].items.map((i) => i.kind)).toEqual(["entry", "entry", "gap", "entry"]);
    expect(g[0].items[2]).toMatchObject({ kind: "gap", ms: 50 * 60_000 });
  });
  test("the newest entry may be running; the gap before it is shown", () => {
    const g = groupByDay(
      [entry(zone, "2026-11-10", "14:00", null, H), entry(zone, "2026-11-10", "09:00", "10:00", H)],
      zone,
    );
    expect(g[0].items.map((i) => i.kind)).toEqual(["entry", "gap", "entry"]);
  });
  test("no gap when the older entry has no end", () => {
    const g = groupByDay(
      [entry(zone, "2026-11-10", "14:00", "15:00", H), entry(zone, "2026-11-10", "09:00", null, H)],
      zone,
    );
    expect(g[0].items.map((i) => i.kind)).toEqual(["entry", "entry"]);
  });
  test("an entry crossing midnight belongs to the day it started", () => {
    const e = {
      startedAt: at(zone, "2026-11-10", "23:00"),
      endedAt: at(zone, "2026-11-11", "01:00"),
      durationMs: 2 * H,
    };
    const g = groupByDay([e], zone);
    expect(g.map((d) => [d.day, d.totalMs])).toEqual([["2026-11-10", 2 * H]]);
  });
  test("empty", () => expect(groupByDay([], zone)).toEqual([]));
});

describe("groupByDay: the zone decides the day", () => {
  const e = [{ startedAt: "2026-11-10T23:30:00Z", endedAt: "2026-11-11T00:30:00Z", durationMs: H }];
  test("Europe/Berlin (UTC+1)", () => expect(groupByDay(e, "Europe/Berlin")[0].day).toBe("2026-11-11"));
  test("Pacific/Auckland (UTC+13)", () => expect(groupByDay(e, "Pacific/Auckland")[0].day).toBe("2026-11-11"));
  test("America/Los_Angeles (UTC-8)", () => expect(groupByDay(e, "America/Los_Angeles")[0].day).toBe("2026-11-10"));
});

describe("colorShares", () => {
  test("sums per color, biggest first, drops empty", () => {
    expect(
      colorShares([
        { clientColor: "#a", durationMs: H },
        { clientColor: "#b", durationMs: 3 * H },
        { clientColor: "#a", durationMs: H },
        { clientColor: null, durationMs: 0 },
      ]),
    ).toEqual([
      { color: "#b", ms: 3 * H },
      { color: "#a", ms: 2 * H },
    ]);
  });
});

describe("rail heights", () => {
  test("proportional within bounds", () => {
    expect(entryHeight(60_000)).toBe(64);
    expect(entryHeight(4 * H)).toBeGreaterThan(entryHeight(2 * H));
    expect(entryHeight(40 * H)).toBe(240);
    expect(gapHeight(15 * 60_000)).toBe(28);
    expect(gapHeight(40 * H)).toBe(56);
  });
});
