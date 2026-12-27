import { describe, expect, test } from "bun:test";
import { dayKey, zonedInstant } from "@track/core/pure";
import { addDays, startOfDay } from "../lib/buckets";
import {
  averageDay,
  dailyTotals,
  dayAxis,
  daySchedule,
  heatLevel,
  heatWeeks,
  isoWeek,
  weekdayAverages,
  weekdayIndex,
  weekGroups,
} from "../lib/widget-stats";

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

describe("calendar weeks", () => {
  test("ISO week numbers, including the year boundaries", () => {
    expect(isoWeek("2024-12-02")).toBe(49);
    expect(isoWeek("2024-12-30")).toBe(1); // belongs to week 1 of 2025
    expect(isoWeek("2025-01-05")).toBe(1);
    expect(isoWeek("2021-01-03")).toBe(53);
    expect(isoWeek("2026-12-28")).toBe(53);
  });
  test("days are grouped by Monday-based week, cut weeks stay one group", () => {
    const keys = ["2024-11-30", "2024-12-01", "2024-12-02", "2024-12-03", "2024-12-09"];
    expect(weekGroups(keys)).toEqual([
      { week: 48, start: 0, count: 2 },
      { week: 49, start: 2, count: 2 },
      { week: 50, start: 4, count: 1 },
    ]);
  });
});

describe("dayAxis", () => {
  test("is 08:00 to 18:00 at least, widened to whole hours around the work", () => {
    expect(dayAxis([])).toEqual({ from: 8, to: 18, step: 2 });
    expect(dayAxis([{ from: 9 * 60, to: 17 * 60, series: 0 }])).toEqual({ from: 8, to: 18, step: 2 });
    expect(dayAxis([{ from: 6 * 60 + 30, to: 21 * 60 + 5, series: 0 }])).toEqual({ from: 6, to: 22, step: 3 });
  });
});

describe.each(["Europe/Berlin", "Pacific/Auckland"])("daySchedule (%s)", (zone) => {
  const now = at(zone, "2026-11-20", "18:00");
  const from = at(zone, "2026-11-16", "12:00");
  const days = Array.from({ length: 5 }, (_, i) => {
    const start = addDays(zone, startOfDay(zone, from), i);
    const key = dayKey(zone, start);
    return { start, end: addDays(zone, start, 1), key, label: key.slice(8), today: false };
  });
  const entry = (id: string, day: string, a: string, b: string) => ({
    ...span(zone, day, a, b),
    projectId: id,
    key: id.toUpperCase(),
    name: id,
    color: null,
  });

  test("puts each entry on the zone's clock, biggest project first", () => {
    const s = daySchedule(
      zone,
      [entry("a", "2026-11-16", "09:15", "11:00"), entry("b", "2026-11-16", "13:00", "18:30")],
      days,
      now,
    );
    expect(s.series.map((x) => x.id)).toEqual(["b", "a"]);
    expect(s.days[0].blocks).toEqual([
      { from: 9 * 60 + 15, to: 11 * 60, series: 1 },
      { from: 13 * 60, to: 18 * 60 + 30, series: 0 },
    ]);
    expect(s.days[0].ms).toBe(1.75 * H + 5.5 * H);
    expect(s.axis).toEqual({ from: 8, to: 19, step: 2 });
  });
  test("splits an entry that crosses midnight into the end of one day and the start of the next", () => {
    const crossing = {
      startedAt: at(zone, "2026-11-17", "23:00").toISOString(),
      endedAt: at(zone, "2026-11-18", "01:30").toISOString(),
      projectId: "a",
      key: "A",
      name: "a",
      color: null,
    };
    const s = daySchedule(zone, [crossing], days, now);
    expect(s.days[1].blocks).toEqual([{ from: 23 * 60, to: 1440, series: 0 }]);
    expect(s.days[2].blocks).toEqual([{ from: 0, to: 90, series: 0 }]);
    expect(s.days[1].ms + s.days[2].ms).toBe(2.5 * H);
  });
  test("a running entry ends now; projects beyond the limit share one 'other' series", () => {
    const running = {
      startedAt: at(zone, "2026-11-20", "16:00").toISOString(),
      endedAt: null,
      projectId: "r",
      key: "R",
      name: "r",
      color: null,
    };
    const day = [
      { ...days[0], start: startOfDay(zone, now), end: addDays(zone, startOfDay(zone, now), 1), key: "2026-11-20" },
    ];
    expect(daySchedule(zone, [running], day, now).days[0].blocks).toEqual([{ from: 16 * 60, to: 18 * 60, series: 0 }]);

    const many = ["a", "b", "c", "d"].map((id, i) =>
      entry(id, "2026-11-16", `${8 + i * 2}:00`, `${9 + i * 2}:${String(10 + i * 10)}`),
    );
    const s = daySchedule(zone, many, days, now, 3);
    expect(s.series.map((x) => x.id)).toEqual(["d", "c", "other"]);
    expect(s.series[2].other).toBe(true);
    expect(s.days[0].blocks.map((b) => b.series)).toEqual([2, 2, 1, 0]);
  });
});

describe("averageDay", () => {
  const day = (...blocks: [number, number][]) => ({ blocks: blocks.map(([from, to]) => ({ from, to, series: 0 })) });
  test("averages the first start and the last end of the days with work", () => {
    const avg = averageDay([day([9 * 60, 12 * 60], [13 * 60, 17 * 60]), day(), day([8 * 60, 16 * 60])]);
    expect(avg).toEqual({ start: 8 * 60 + 30, end: 16 * 60 + 30 });
  });
  test("is null when nothing was tracked", () => {
    expect(averageDay([day(), day()])).toBeNull();
  });
});
