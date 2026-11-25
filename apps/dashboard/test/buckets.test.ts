import { describe, expect, test } from "bun:test";
import {
  addDays,
  addMonths,
  bucketTotals,
  formatDate,
  hourlyHeatmap,
  overlapMs,
  parseDate,
  startOfWeek,
} from "../lib/buckets";

const H = 3_600_000;
// Local times, so the tests don't depend on the machine's zone as long as TZ is fixed (see package.json).
const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).toISOString();
const day = (y: number, m: number, d: number) => ({ start: new Date(y, m - 1, d), end: new Date(y, m - 1, d + 1) });

describe("calendar helpers", () => {
  test("startOfWeek is Monday, also for Sunday", () => {
    expect(formatDate(startOfWeek(new Date(2026, 10, 25)))).toBe("2026-11-23"); // Wednesday
    expect(formatDate(startOfWeek(new Date(2026, 10, 29)))).toBe("2026-11-23"); // Sunday
    expect(formatDate(startOfWeek(new Date(2026, 10, 23)))).toBe("2026-11-23"); // Monday
  });

  test("addDays and addMonths cross month and year boundaries", () => {
    expect(formatDate(addDays(new Date(2026, 11, 31), 1))).toBe("2027-01-01");
    expect(formatDate(addMonths(new Date(2026, 0, 31), 1))).toBe("2026-02-01");
    expect(formatDate(addMonths(new Date(2026, 0, 15), -1))).toBe("2025-12-01");
  });

  test("parseDate and formatDate round-trip", () => {
    expect(formatDate(parseDate("2026-02-28"))).toBe("2026-02-28");
  });
});

describe("overlapMs", () => {
  const now = new Date(2026, 10, 25, 12);

  test("entry fully inside a bucket", () => {
    const s = { startedAt: at(2026, 11, 25, 9), endedAt: at(2026, 11, 25, 10, 30) };
    expect(overlapMs(s, day(2026, 11, 25), now)).toBe(1.5 * H);
  });

  test("entry outside a bucket", () => {
    const s = { startedAt: at(2026, 11, 24, 9), endedAt: at(2026, 11, 24, 10) };
    expect(overlapMs(s, day(2026, 11, 25), now)).toBe(0);
  });

  test("running entry counts up to now", () => {
    const s = { startedAt: at(2026, 11, 25, 9), endedAt: null };
    expect(overlapMs(s, day(2026, 11, 25), now)).toBe(3 * H);
  });
});

describe("bucketTotals", () => {
  const now = new Date(2026, 10, 26, 12);

  test("an entry crossing midnight is split between the two days", () => {
    const s = [{ startedAt: at(2026, 11, 24, 22), endedAt: at(2026, 11, 25, 1) }];
    expect(bucketTotals(s, [day(2026, 11, 24), day(2026, 11, 25)], now)).toEqual([2 * H, 1 * H]);
  });

  test("an entry crossing a month boundary is split between the months", () => {
    const s = [{ startedAt: at(2026, 10, 31, 23), endedAt: at(2026, 11, 1, 2) }];
    const oct = { start: new Date(2026, 9, 1), end: new Date(2026, 10, 1) };
    const nov = { start: new Date(2026, 10, 1), end: new Date(2026, 11, 1) };
    expect(bucketTotals(s, [oct, nov], now)).toEqual([1 * H, 2 * H]);
  });

  test("day buckets add up to the entry duration (no loss, no double count)", () => {
    const s = [{ startedAt: at(2026, 11, 22, 20), endedAt: at(2026, 11, 25, 6) }];
    const buckets = [22, 23, 24, 25, 26].map((d) => day(2026, 11, d));
    const totals = bucketTotals(s, buckets, now);
    expect(totals.reduce((a, b) => a + b, 0)).toBe(
      new Date(s[0].endedAt as string).getTime() - new Date(s[0].startedAt).getTime(),
    );
  });

  test("DST change days are 23 and 25 hours long, and entries still add up", () => {
    // Europe/Berlin: clocks go forward on 2026-03-29 (23h day) and back on 2026-10-25 (25h day).
    const spring = [{ startedAt: at(2026, 3, 29, 0), endedAt: at(2026, 3, 30, 0) }];
    expect(bucketTotals(spring, [day(2026, 3, 29)], now)).toEqual([23 * H]);
    const autumn = [{ startedAt: at(2026, 10, 25, 0), endedAt: at(2026, 10, 26, 0) }];
    expect(bucketTotals(autumn, [day(2026, 10, 25)], now)).toEqual([25 * H]);
  });

  test("a running entry is counted in the bucket containing now only up to now", () => {
    const s = [{ startedAt: at(2026, 11, 26, 8), endedAt: null }];
    expect(bucketTotals(s, [day(2026, 11, 26), day(2026, 11, 27)], now)).toEqual([4 * H, 0]);
  });
});

describe("hourlyHeatmap", () => {
  const week = { start: new Date(2026, 10, 23), end: new Date(2026, 10, 30) };
  const now = new Date(2026, 10, 30);

  test("splits a span at hour boundaries on the right weekday", () => {
    // Wed 25 Nov 2026, 09:30-11:15
    const g = hourlyHeatmap([{ startedAt: at(2026, 11, 25, 9, 30), endedAt: at(2026, 11, 25, 11, 15) }], week, now);
    expect(g[2][9]).toBe(H / 2);
    expect(g[2][10]).toBe(H);
    expect(g[2][11]).toBe(H / 4);
  });

  test("splits at midnight and clips to the range", () => {
    // Sun 29 Nov 23:00 - Mon 30 Nov 01:00; Monday is outside the range
    const g = hourlyHeatmap([{ startedAt: at(2026, 11, 29, 23), endedAt: at(2026, 11, 30, 1) }], week, now);
    expect(g[6][23]).toBe(H);
    expect(g.flat().reduce((a, b) => a + b, 0)).toBe(H);
  });
});
