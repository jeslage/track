import { describe, expect, test } from "bun:test";
import { formatDate, parseDate } from "../lib/buckets";
import { resolvePeriod } from "../lib/period";

const now = new Date(2026, 10, 25, 14); // Wed 25 Nov 2026

describe("resolvePeriod: week", () => {
  const p = resolvePeriod("week", undefined, now);

  test("spans Monday to Sunday with seven day buckets", () => {
    expect(formatDate(p.from)).toBe("2026-11-23");
    expect(formatDate(p.to)).toBe("2026-11-30");
    expect(p.days.map((d) => d.label)).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  });

  test("marks today and has no next period while current", () => {
    expect(p.days.filter((d) => d.today).map((d) => d.label)).toEqual(["Wed"]);
    expect(p.includesToday).toBe(true);
    expect(p.next).toBeNull();
    expect(p.prev).toBe("2026-11-16");
  });

  test("an anchor in a past week gives that week and a next link", () => {
    const past = resolvePeriod("week", parseDate("2026-11-04"), now);
    expect(formatDate(past.from)).toBe("2026-11-02");
    expect(past.includesToday).toBe(false);
    expect(past.next).toBe("2026-11-09");
    expect(past.days.some((d) => d.today)).toBe(false);
  });
});

describe("resolvePeriod: month", () => {
  test("November has 30 day buckets labelled by day of month", () => {
    const p = resolvePeriod("month", undefined, now);
    expect(p.days).toHaveLength(30);
    expect(p.days[0].label).toBe("1");
    expect(p.days[29].label).toBe("30");
    expect(p.label).toBe("November 2026");
  });

  test("31-day, leap-year February and year-boundary cases", () => {
    expect(resolvePeriod("month", parseDate("2026-10-10"), now).days).toHaveLength(31);
    expect(resolvePeriod("month", parseDate("2028-02-10"), now).days).toHaveLength(29);
    const jan = resolvePeriod("month", parseDate("2027-01-15"), now);
    expect(jan.prev).toBe("2026-12-01");
    expect(jan.next).toBe("2027-02-01");
  });

  test("DST months still have one bucket per calendar day", () => {
    expect(resolvePeriod("month", parseDate("2026-03-10"), now).days).toHaveLength(31);
    expect(resolvePeriod("month", parseDate("2026-10-10"), now).days).toHaveLength(31);
  });
});
