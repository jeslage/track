import { describe, expect, test } from "bun:test";
import { zonedInstant } from "@track/core/pure";
import { dailyTotals, heatLevel, heatWeeks, weekdayAverages, weekdayIndex } from "../lib/widget-stats";

const H = 3_600_000;
const at = (zone: string, day: string, hm: string) => {
  const [y, m, d] = day.split("-").map(Number);
  const [h, min] = hm.split(":").map(Number);
  return zonedInstant(zone, y, m, d, h, min);
};
const span = (zone: string, day: string, from: string, to: string) => ({
  startedAt: at(zone, day, from).toISOString(),
  endedAt: at(zone, day, to).toISOString(),
});

describe.each(["Europe/Berlin", "Pacific/Auckland"])("dailyTotals (%s)", (zone) => {
  const now = at(zone, "2026-11-20", "18:00");
  test("cuts days at the zone's midnight and splits an entry that crosses it", () => {
    const spans = [
      span(zone, "2026-11-16", "09:00", "11:00"),
      {
        startedAt: at(zone, "2026-11-17", "23:00").toISOString(),
        endedAt: at(zone, "2026-11-18", "01:00").toISOString(),
      },
    ];
    const d = dailyTotals(spans, zone, at(zone, "2026-11-16", "12:00"), 4, now);
    expect(d.map((x) => x.key)).toEqual(["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19"]);
    expect(d.map((x) => x.ms)).toEqual([2 * H, H, H, 0]);
  });
  test("a running entry counts up to now", () => {
    const running = [{ startedAt: at(zone, "2026-11-20", "16:00").toISOString(), endedAt: null }];
    expect(dailyTotals(running, zone, at(zone, "2026-11-20", "00:00"), 1, now)[0].ms).toBe(2 * H);
  });
  test("days stay whole across a clock change", () => {
    const d = dailyTotals([], zone, at(zone, "2026-03-27", "12:00"), 5, now);
    expect(d.map((x) => x.key)).toEqual(["2026-03-27", "2026-03-28", "2026-03-29", "2026-03-30", "2026-03-31"]);
  });
});

describe("weekdays and the heatmap grid", () => {
  test("weekday index is Monday first", () => {
    expect(weekdayIndex("2026-11-16")).toBe(0); // Monday
    expect(weekdayIndex("2026-11-22")).toBe(6); // Sunday
  });
  test("averages count empty days as zero", () => {
    const daily = [
      { key: "2026-11-16", ms: 8 * H },
      { key: "2026-11-17", ms: 0 },
      { key: "2026-11-23", ms: 4 * H },
    ];
    const avg = weekdayAverages(daily);
    expect(avg[0]).toBe(6 * H);
    expect(avg[1]).toBe(0);
    expect(avg[2]).toBe(0);
  });
  test("levels run 0 to 4 against the busiest day", () => {
    expect([0, 1, 4 * H, 8 * H].map((ms) => heatLevel(ms, 8 * H))).toEqual([0, 1, 2, 4]);
    expect(heatLevel(5 * H, 0)).toBe(0);
  });
  test("weeks are Monday-first columns, padded at both ends", () => {
    const daily = ["2026-11-18", "2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22", "2026-11-23"].map((key) => ({
      key,
      ms: 0,
    }));
    const weeks = heatWeeks(daily);
    expect(weeks).toHaveLength(2);
    expect(weeks[0].map((c) => c?.key ?? null)).toEqual([
      null,
      null,
      "2026-11-18",
      "2026-11-19",
      "2026-11-20",
      "2026-11-21",
      "2026-11-22",
    ]);
    expect(weeks[1].map((c) => c?.key ?? null)).toEqual(["2026-11-23", null, null, null, null, null, null]);
    expect(heatWeeks([])).toEqual([]);
  });
});

import { sampleDaily, sampleLatest, sampleStats, sampleToday } from "../lib/widget-samples";

describe.each(["Europe/Berlin", "Pacific/Auckland"])("widget samples (%s)", (zone) => {
  const now = at(zone, "2026-12-15", "11:00");
  const names = { design: "a", standup: "b", build: "c", review: "d", docs: "e" };
  test("daily samples end today and are repeatable", () => {
    const d = sampleDaily(zone, 53, now);
    expect(d.at(-1)?.key).toBe("2026-12-15");
    expect(weekdayIndex(d[0].key)).toBe(0);
    expect(sampleDaily(zone, 53, now)).toEqual(d);
    expect(d.some((x) => x.ms > 0)).toBe(true);
  });
  test("today's entries are today, newest first, with no overlap", () => {
    const e = sampleToday(zone, now, names);
    expect(e.map((x) => x.startedAt)).toEqual([...e.map((x) => x.startedAt)].sort().reverse());
    for (const [i, x] of e.entries())
      if (e[i + 1]) expect(Date.parse(e[i + 1].endedAt ?? "")).toBeLessThanOrEqual(Date.parse(x.startedAt));
    expect(sampleLatest(zone, now, names).every((x) => x.durationMs > 0)).toBe(true);
  });
  test("stats add up", () => {
    const s = sampleStats(Array.from({ length: 7 }, (_, i) => ({ label: String(i), today: i === 2 })));
    expect(s.totalMs).toBe(s.days.reduce((a, d) => a + d.ms, 0));
    expect(s.todayMs).toBeGreaterThan(0);
    expect(s.projects.length).toBeGreaterThan(0);
  });
});
