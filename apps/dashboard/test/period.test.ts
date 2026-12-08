import { describe, expect, test } from "bun:test";
import { zonedInstant } from "@track/core/pure";
import { formatDate } from "../lib/buckets";
import { resolvePeriod } from "../lib/period";

const Z = "Europe/Berlin";
const now = zonedInstant(Z, 2026, 11, 25, 14); // Wed 25 Nov 2026

describe("resolvePeriod: week", () => {
  const p = resolvePeriod(Z, "week", undefined, now);

  test("spans Monday to Sunday with seven day buckets", () => {
    expect(formatDate(Z, p.from)).toBe("2026-11-23");
    expect(formatDate(Z, p.to)).toBe("2026-11-30");
    expect(p.days.map((d) => d.label)).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  });

  test("marks today and has no next period while current", () => {
    expect(p.days.filter((d) => d.today).map((d) => d.label)).toEqual(["Wed"]);
    expect(p.includesToday).toBe(true);
    expect(p.next).toBeNull();
    expect(p.prev).toBe("2026-11-16");
  });

  test("an anchor in a past week gives that week and a next link", () => {
    const past = resolvePeriod(Z, "week", "2026-11-04", now);
    expect(formatDate(Z, past.from)).toBe("2026-11-02");
    expect(past.includesToday).toBe(false);
    expect(past.next).toBe("2026-11-09");
    expect(past.days.some((d) => d.today)).toBe(false);
  });
});

describe("resolvePeriod: month", () => {
  test("November has 30 day buckets labelled by day of month", () => {
    const p = resolvePeriod(Z, "month", undefined, now);
    expect(p.days).toHaveLength(30);
    expect(p.days[0].label).toBe("1");
    expect(p.days[29].label).toBe("30");
    expect(p.label).toBe("November 2026");
  });

  test("31-day, leap-year February and year-boundary cases", () => {
    expect(resolvePeriod(Z, "month", "2026-10-10", now).days).toHaveLength(31);
    expect(resolvePeriod(Z, "month", "2028-02-10", now).days).toHaveLength(29);
    const jan = resolvePeriod(Z, "month", "2027-01-15", now);
    expect(jan.prev).toBe("2026-12-01");
    expect(jan.next).toBe("2027-02-01");
  });

  test("DST months still have one bucket per calendar day", () => {
    expect(resolvePeriod(Z, "month", "2026-03-10", now).days).toHaveLength(31);
    expect(resolvePeriod(Z, "month", "2026-10-10", now).days).toHaveLength(31);
  });
});

describe("resolvePeriod: zones", () => {
  test("the same moment is in different weeks and days for different zones", () => {
    // Sunday 23:30 in New York is already Monday in Berlin.
    const moment = zonedInstant("America/New_York", 2026, 11, 29, 23, 30);
    const ny = resolvePeriod("America/New_York", "week", undefined, moment);
    const berlin = resolvePeriod(Z, "week", undefined, moment);
    expect(formatDate("America/New_York", ny.from)).toBe("2026-11-23");
    expect(formatDate(Z, berlin.from)).toBe("2026-11-30");
    expect(ny.days.find((d) => d.today)?.label).toBe("Sun");
    expect(berlin.days.find((d) => d.today)?.label).toBe("Mon");
  });

  test("a DST week has seven buckets, one of them 23 hours long", () => {
    const p = resolvePeriod(Z, "week", "2026-03-30", now); // the week of 23 March contains the 29th
    const hours = p.days.map((d) => (d.end.getTime() - d.start.getTime()) / 3_600_000);
    expect(p.days).toHaveLength(7);
    expect(hours.filter((h) => h === 23)).toHaveLength(0); // 30 March starts after the change
    const before = resolvePeriod(Z, "week", "2026-03-25", now);
    expect(before.days.map((d) => (d.end.getTime() - d.start.getTime()) / 3_600_000)).toContain(23);
  });
});

describe("resolvePeriod: language", () => {
  test("week day labels and the month name follow the locale, in the zone's days", () => {
    const week = resolvePeriod(Z, "week", undefined, now, "de");
    expect(week.days.map((d) => d.label)).toEqual(["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"]);
    expect(resolvePeriod(Z, "month", undefined, now, "de").label).toBe("November 2026");
    expect(resolvePeriod(Z, "month", "2026-03-01", now, "de").label).toBe("März 2026");
    expect(resolvePeriod(Z, "month", "2026-03-01", now, "en").label).toBe("March 2026");
  });

  test("the same instant gets the same weekday in another zone's week", () => {
    const auckland = resolvePeriod("Pacific/Auckland", "week", "2026-11-25", now, "de");
    expect(auckland.days.map((d) => d.label)[0]).toBe("Mo");
  });
});

describe("parsePeriodPage: language", () => {
  test("the detail pages' period follows the locale too", async () => {
    const { parsePeriodPage } = await import("../lib/view-params");
    const de = parsePeriodPage(Z, { range: "week", date: "2026-11-25" }, "de");
    expect(de.period.days.map((d) => d.label)[0]).toBe("Mo");
    expect(parsePeriodPage(Z, { range: "week", date: "2026-11-25" }).period.days.map((d) => d.label)[0]).toBe("Mon");
  });
});
