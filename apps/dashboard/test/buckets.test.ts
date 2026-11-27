import { describe, expect, test } from "bun:test";
import { zonedInstant } from "@track/core/pure";
import { addDays, addMonths, bucketTotals, formatDate, overlapMs, parseDate, startOfWeek } from "../lib/buckets";

const H = 3_600_000;
const Z = "Europe/Berlin";
// Wall-clock times in the zone under test, so the tests never depend on the machine's zone.
const instant = (zone: string, y: number, m: number, d: number, h = 0, min = 0) => zonedInstant(zone, y, m, d, h, min);
const at = (y: number, m: number, d: number, h = 0, min = 0) => instant(Z, y, m, d, h, min).toISOString();
const day = (y: number, m: number, d: number, zone = Z) => ({
  start: instant(zone, y, m, d),
  end: instant(zone, y, m, d + 1),
});

describe("calendar helpers", () => {
  test("startOfWeek is Monday, also for Sunday", () => {
    expect(formatDate(Z, startOfWeek(Z, instant(Z, 2026, 11, 25)))).toBe("2026-11-23"); // Wednesday
    expect(formatDate(Z, startOfWeek(Z, instant(Z, 2026, 11, 29)))).toBe("2026-11-23"); // Sunday
    expect(formatDate(Z, startOfWeek(Z, instant(Z, 2026, 11, 23)))).toBe("2026-11-23"); // Monday
  });

  test("addDays and addMonths cross month and year boundaries", () => {
    expect(formatDate(Z, addDays(Z, instant(Z, 2026, 12, 31), 1))).toBe("2027-01-01");
    expect(formatDate(Z, addMonths(Z, instant(Z, 2026, 1, 31), 1))).toBe("2026-02-01");
    expect(formatDate(Z, addMonths(Z, instant(Z, 2026, 1, 15), -1))).toBe("2025-12-01");
  });

  test("parseDate and formatDate round-trip", () => {
    expect(formatDate(Z, parseDate(Z, "2026-02-28"))).toBe("2026-02-28");
  });

  test("the same instant is a different day in another zone", () => {
    const late = new Date("2026-01-31T23:30:00Z");
    expect(formatDate("America/New_York", late)).toBe("2026-01-31");
    expect(formatDate("Europe/Berlin", late)).toBe("2026-02-01");
    expect(formatDate("Pacific/Auckland", late)).toBe("2026-02-01");
  });
});

describe("overlapMs", () => {
  const now = instant(Z, 2026, 11, 25, 12);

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
  const now = instant(Z, 2026, 11, 26, 12);

  test("an entry crossing midnight is split between the two days", () => {
    const s = [{ startedAt: at(2026, 11, 24, 22), endedAt: at(2026, 11, 25, 1) }];
    expect(bucketTotals(s, [day(2026, 11, 24), day(2026, 11, 25)], now)).toEqual([2 * H, 1 * H]);
  });

  test("an entry crossing a month boundary is split between the months", () => {
    const s = [{ startedAt: at(2026, 10, 31, 23), endedAt: at(2026, 11, 1, 2) }];
    const oct = { start: instant(Z, 2026, 10, 1), end: instant(Z, 2026, 11, 1) };
    const nov = { start: instant(Z, 2026, 11, 1), end: instant(Z, 2026, 12, 1) };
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

  test("the same entry lands on different days for people in different zones", () => {
    // 23:30 on 31 January in New York is 05:30 on 1 February in Berlin.
    const s = [{ startedAt: at(2026, 2, 1, 5, 30), endedAt: at(2026, 2, 1, 6, 30) }];
    const ny = [day(2026, 1, 31, "America/New_York"), day(2026, 2, 1, "America/New_York")];
    const berlin = [day(2026, 1, 31), day(2026, 2, 1)];
    expect(bucketTotals(s, ny, now)).toEqual([0.5 * H, 0.5 * H]); // it runs 23:30 to 00:30 there
    expect(bucketTotals(s, berlin, now)).toEqual([0, 1 * H]);
  });

  test("a running entry is counted in the bucket containing now only up to now", () => {
    const s = [{ startedAt: at(2026, 11, 26, 8), endedAt: null }];
    expect(bucketTotals(s, [day(2026, 11, 26), day(2026, 11, 27)], now)).toEqual([4 * H, 0]);
  });
});
