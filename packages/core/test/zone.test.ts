import { expect, test } from "bun:test";
import {
  addDays,
  addMonths,
  dayKey,
  dayStart,
  formatClock,
  isDayKey,
  isZone,
  monthKey,
  parseZonedInput,
  resolveZone,
  startOfMonth,
  startOfWeek,
  toZonedInput,
  weekdayIndex,
  zonedInstant,
  zonedParts,
} from "../src/pure";

const BERLIN = "Europe/Berlin";
const NY = "America/New_York";
const iso = (d: Date) => d.toISOString();

test("zone names are checked, and a bad one falls back instead of throwing", () => {
  expect(isZone("Europe/Berlin")).toBe(true);
  expect(isZone("Mars/Olympus")).toBe(false);
  expect(isZone("")).toBe(false);
  expect(isZone(undefined)).toBe(false);
  expect(resolveZone("Mars/Olympus", "Asia/Tokyo")).toBe("Asia/Tokyo");
  expect(resolveZone(null, "nope")).toBe(resolveZone());
});

test("an instant reads differently on each zone's clock", () => {
  const at = "2026-01-31T23:30:00Z";
  expect(dayKey(NY, at)).toBe("2026-01-31");
  expect(dayKey(BERLIN, at)).toBe("2026-02-01");
  expect(dayKey("Asia/Kolkata", at)).toBe("2026-02-01");
  expect(formatClock("Asia/Kolkata", at)).toBe("05:00");
  expect(formatClock(NY, at)).toBe("18:30");
  expect(zonedParts("Pacific/Auckland", "2026-01-31T12:00:00Z").hour).toBe(1);
});

test("midnight of a day is the zone's, so days are 23 or 25 hours on DST changes", () => {
  expect(iso(dayStart(BERLIN, "2026-01-15"))).toBe("2026-01-14T23:00:00.000Z");
  expect(iso(dayStart(BERLIN, "2026-07-15"))).toBe("2026-07-14T22:00:00.000Z");
  const hours = (zone: string, day: string) =>
    (dayStart(zone, addDays(day, 1)).getTime() - dayStart(zone, day).getTime()) / 3_600_000;
  expect(hours(BERLIN, "2026-03-29")).toBe(23); // spring forward
  expect(hours(BERLIN, "2026-10-25")).toBe(25); // fall back
  expect(hours(NY, "2026-03-08")).toBe(23);
  expect(hours(NY, "2026-11-01")).toBe(25);
  expect(hours("Australia/Lord_Howe", "2026-10-04")).toBe(23.5); // a 30 minute change
  expect(hours("Asia/Kolkata", "2026-07-01")).toBe(24);
});

test("a wall time in the skipped hour moves forward, an ambiguous one takes the earlier instant", () => {
  // Berlin 2026-03-29: 02:00 → 03:00, so 02:30 doesn't exist.
  expect(iso(zonedInstant(BERLIN, 2026, 3, 29, 2, 30))).toBe("2026-03-29T01:30:00.000Z"); // 03:30 CEST
  // Berlin 2026-10-25: 03:00 → 02:00, so 02:30 happens twice; the first is still CEST (+2).
  expect(iso(zonedInstant(BERLIN, 2026, 10, 25, 2, 30))).toBe("2026-10-25T00:30:00.000Z");
  expect(iso(zonedInstant(NY, 2026, 11, 1, 1, 30))).toBe("2026-11-01T05:30:00.000Z"); // EDT, the first 01:30
  expect(iso(zonedInstant("Pacific/Auckland", 2026, 1, 1, 12, 0))).toBe("2025-12-31T23:00:00.000Z"); // +13
});

test("weeks start on Monday and months roll over years, on day keys", () => {
  expect(weekdayIndex("2026-03-02")).toBe(0);
  expect(weekdayIndex("2026-03-08")).toBe(6);
  expect(startOfWeek("2026-03-08")).toBe("2026-03-02");
  expect(startOfWeek("2026-01-01")).toBe("2025-12-29");
  expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  expect(addMonths("2026-12-15", 1)).toBe("2027-01-01");
  expect(addMonths("2026-01-31", -1)).toBe("2025-12-01");
  expect(startOfMonth("2026-05-17")).toBe("2026-05-01");
  expect(monthKey("2026-05-17")).toBe("2026-05");
  expect(isDayKey("2026-02-30")).toBe(false);
  expect(isDayKey("2026-02-28")).toBe(true);
});

test("datetime-local values go both ways on the zone's clock", () => {
  const at = new Date("2026-07-01T10:15:42Z");
  expect(toZonedInput(BERLIN, at)).toBe("2026-07-01T12:15");
  expect(toZonedInput("Asia/Tokyo", at)).toBe("2026-07-01T19:15");
  expect(iso(parseZonedInput("Asia/Tokyo", "2026-07-01T19:15")!)).toBe("2026-07-01T10:15:00.000Z");
  expect(iso(parseZonedInput(NY, "2026-07-01T06:15")!)).toBe("2026-07-01T10:15:00.000Z");
  expect(parseZonedInput(NY, "2026-02-30T06:15")).toBeUndefined();
  expect(parseZonedInput(NY, "2026-07-01T24:00")).toBeUndefined();
  expect(parseZonedInput(NY, "nonsense")).toBeUndefined();
});

test("the result doesn't depend on the process zone", () => {
  // Run the suite with TZ=UTC and TZ=Asia/Tokyo: every expectation above is explicit about its zone.
  expect(dayKey(BERLIN, "2026-01-31T23:30:00Z")).toBe("2026-02-01");
});
