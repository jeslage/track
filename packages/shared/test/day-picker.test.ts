import { expect, test } from "bun:test";
import { dayKey } from "@track/core/pure";
import {
  clampInput,
  dateToDay,
  dayGap,
  dayToDate,
  hourLimit,
  joinInput,
  joinMonth,
  labelInput,
  labelMonth,
  minuteLimit,
  minuteOptions,
  parseTime,
  shiftMonth,
  splitInput,
  splitMonth,
  stepTime,
  withDay,
  withinMax,
  withTime,
} from "../src/day-picker";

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

test("labels follow the language", () => {
  expect(labelMonth("2026-03", "de")).toBe("März 2026");
  expect(labelInput("2026-11-30T09:05", "de")).toBe("30. Nov. 2026, 09:05");
  expect(labelInput("2026-11-30T09:05", "en")).toBe("30 Nov 2026, 09:05");
});

test("withDay keeps the time, withTime keeps the day (zone-free)", () => {
  expect(withDay("2026-03-05T14:30", "2026-03-06")).toBe("2026-03-06T14:30");
  expect(withDay("", "2026-03-06")).toBe("2026-03-06T00:00");
  expect(withTime("2026-03-05T14:30", 9, 5, "2026-01-01")).toBe("2026-03-05T09:05");
  expect(withTime("", 9, 5, "2026-01-01")).toBe("2026-01-01T09:05");
});

test("dayGap counts whole days between two values, across a DST change", () => {
  expect(dayGap("2026-03-28T10:00", "2026-03-28T12:00")).toBe(0);
  expect(dayGap("2026-03-28T23:00", "2026-03-29T01:00")).toBe(1);
  expect(dayGap("2026-03-28T10:00", "2026-03-30T10:00")).toBe(2);
  expect(dayGap("", "2026-03-30T10:00")).toBe(0);
});

test("parseTime reads typed times", () => {
  expect(parseTime("930")).toEqual({ hour: 9, minute: 30 });
  expect(parseTime("09:30")).toEqual({ hour: 9, minute: 30 });
  expect(parseTime("9.30")).toEqual({ hour: 9, minute: 30 });
  expect(parseTime("1430")).toEqual({ hour: 14, minute: 30 });
  expect(parseTime("14")).toEqual({ hour: 14, minute: 0 });
  expect(parseTime(" 9 ")).toEqual({ hour: 9, minute: 0 });
  for (const bad of ["", "24:00", "12:60", "abc", "9:5", "12345"]) expect(parseTime(bad)).toBeUndefined();
});

test("stepTime moves to the next or previous five minutes and wraps", () => {
  expect(stepTime({ hour: 14, minute: 30 }, 1)).toEqual({ hour: 14, minute: 35 });
  expect(stepTime({ hour: 14, minute: 32 }, 1)).toEqual({ hour: 14, minute: 35 });
  expect(stepTime({ hour: 14, minute: 32 }, -1)).toEqual({ hour: 14, minute: 30 });
  expect(stepTime({ hour: 14, minute: 30 }, -1)).toEqual({ hour: 14, minute: 25 });
  expect(stepTime({ hour: 23, minute: 55 }, 1)).toEqual({ hour: 0, minute: 0 });
  expect(stepTime({ hour: 0, minute: 0 }, -1)).toEqual({ hour: 23, minute: 55 });
});
