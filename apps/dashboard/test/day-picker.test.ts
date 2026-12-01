import { expect, test } from "bun:test";
import { dayKey } from "@track/core/pure";
import {
  clampInput,
  dateToDay,
  dayToDate,
  hourLimit,
  joinInput,
  joinMonth,
  labelInput,
  labelMonth,
  minuteLimit,
  minuteOptions,
  shiftMonth,
  splitInput,
  splitMonth,
  withinMax,
} from "@/lib/day-picker";

// Every test names its zone (the suite also runs under two process zones).
test("a day survives the calendar widget round trip, DST days included", () => {
  for (const day of ["2026-03-29", "2026-10-25", "2026-09-27", "2026-04-05", "2026-12-31"]) {
    expect(dateToDay(dayToDate(day))).toBe(day);
  }
});

test("today comes from the display zone, not the process zone", () => {
  const instant = new Date("2026-11-30T23:30:00Z");
  expect(dayKey("Europe/Berlin", instant)).toBe("2026-12-01");
  expect(dayKey("America/Los_Angeles", instant)).toBe("2026-11-30");
  expect(dateToDay(dayToDate(dayKey("Pacific/Auckland", instant)))).toBe("2026-12-01");
});

test("splitInput and joinInput round trip and reject bad values", () => {
  expect(splitInput("2026-11-30T09:05")).toEqual({ day: "2026-11-30", hour: 9, minute: 5 });
  expect(joinInput("2026-11-30", 9, 5)).toBe("2026-11-30T09:05");
  for (const bad of ["", "2026-11-30", "2026-02-30T10:00", "2026-11-30T24:00", "2026-11-30T10:60"]) {
    expect(splitInput(bad)).toBeUndefined();
  }
});

test("clampInput holds a value to max and leaves empty values alone", () => {
  expect(clampInput("2026-11-30T15:00", "2026-11-30T14:30")).toBe("2026-11-30T14:30");
  expect(clampInput("2026-11-29T23:59", "2026-11-30T14:30")).toBe("2026-11-29T23:59");
  expect(clampInput("", "2026-11-30T14:30")).toBe("");
  expect(clampInput("2026-12-01T00:00")).toBe("2026-12-01T00:00");
  expect(withinMax("2026-11-30T14:31", "2026-11-30T14:30")).toBe(false);
  expect(withinMax("", "2026-11-30T14:30")).toBe(true);
});

test("hour and minute limits only bite on the max's own day and hour", () => {
  const max = "2026-11-30T14:30";
  expect(hourLimit("2026-11-30", max)).toBe(14);
  expect(hourLimit("2026-11-29", max)).toBe(23);
  expect(minuteLimit("2026-11-30", 14, max)).toBe(30);
  expect(minuteLimit("2026-11-30", 13, max)).toBe(59);
  expect(minuteLimit("2026-11-29", 14, max)).toBe(59);
});

test("minute options are a 5-minute grid plus an off-grid current value", () => {
  expect(minuteOptions()).toHaveLength(12);
  expect(minuteOptions(0)).not.toContain(60);
  expect(minuteOptions(7)).toEqual([0, 5, 7, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]);
});

test("month helpers", () => {
  expect(splitMonth("2026-11")).toEqual([2026, 11]);
  expect(splitMonth("2026-13")).toBeUndefined();
  expect(joinMonth(2026, 3)).toBe("2026-03");
  expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  expect(labelMonth("2026-11")).toBe("November 2026");
  expect(labelMonth("")).toBe("");
  expect(labelInput("2026-11-30T09:05")).toBe("30 Nov 2026, 09:05");
  expect(labelInput("")).toBe("");
});
