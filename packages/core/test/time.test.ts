import { expect, test } from "bun:test";
import { formatDuration, formatHours, parseDuration } from "../src/pure";
import { parseAt, parseHours, plannedUsage } from "../src/time";

test("parseDuration", () => {
  expect(parseDuration("1h30")).toBe(90 * 60_000);
  expect(parseDuration("45m")).toBe(45 * 60_000);
  expect(parseDuration("2h")).toBe(120 * 60_000);
  expect(parseDuration("abc")).toBeUndefined();
});

test("parseAt", () => {
  const now = new Date(2026, 10, 24, 12, 0);
  expect(parseAt("15m ago", now)?.getTime()).toBe(now.getTime() - 15 * 60_000);
  expect(parseAt("09:30", now)?.getHours()).toBe(9);
  expect(parseAt("25:00", now)).toBeUndefined();
  expect(parseAt("nonsense", now)).toBeUndefined();
});

test("formatDuration", () => {
  expect(formatDuration(0)).toBe("0m");
  expect(formatDuration(30_000)).toBe("<1m");
  expect(formatDuration(90 * 60_000)).toBe("1h 30m");
});

test("parseHours", () => {
  expect(parseHours("40")).toBe(2400);
  expect(parseHours("7.5")).toBe(450);
  expect(parseHours("7,5")).toBe(450);
  expect(parseHours("7:30")).toBe(450);
  expect(parseHours("7h30")).toBe(450);
  expect(parseHours("40d", 8)).toBe(40 * 8 * 60);
  expect(parseHours("5 days", 7.5)).toBe(5 * 450);
  expect(parseHours("1,5d", 8)).toBe(720);
  expect(parseHours("2d 4h", 8)).toBe(2 * 480 + 240);
  expect(parseHours("2d 3d", 8)).toBeUndefined();
  expect(parseHours("d", 8)).toBeUndefined();
  expect(parseHours("abc")).toBeUndefined();
  expect(parseHours("-2")).toBeUndefined();
});

test("formatDuration and formatHours follow a language tag", () => {
  expect(formatDuration(90 * 60_000, "en-GB")).toBe("1h 30m");
  expect(formatDuration(65 * 60_000, "en-GB")).toBe("1h 05m");
  expect(formatDuration(65 * 60_000, "de")).toBe("1h 05min");
  expect(formatDuration(5 * 60_000, "de")).toBe("5min");
  expect(formatDuration(30_000, "de")).toBe("<1min");
  expect(formatDuration(0, "de")).toBe("0min");
  expect(formatHours(450, "de")).toBe("7h 30min");
  expect(formatHours(0, "de")).toBe("0min");
});

test("formatHours", () => {
  expect(formatHours(450)).toBe("7h 30m");
  expect(formatHours(2400)).toBe("40h");
  expect(formatHours(6)).toBe("6m");
  expect(formatHours(0)).toBe("0m");
});

test("plannedUsage", () => {
  expect(plannedUsage(1_800_000, 60)).toBe(0.5);
  expect(plannedUsage(7_200_000, 60)).toBe(2);
  expect(plannedUsage(0, 60)).toBe(0);
  expect(plannedUsage(1000, null)).toBeNull();
  expect(plannedUsage(1000, 0)).toBeNull();
});

test("parsePlannedTime keeps what was typed apart: days, the rest, and the total", async () => {
  const { parsePlanned, parsePlannedTime } = await import("../src/pure");
  expect(parsePlannedTime("2d 4h", 8)).toEqual({ days: 2, extraMinutes: 240, totalMinutes: 2 * 8 * 60 + 240 });
  expect(parsePlannedTime("1,5 days", 7.5)).toEqual({ days: 1.5, extraMinutes: 0, totalMinutes: 675 });
  expect(parsePlannedTime("7:30", 8)).toEqual({ days: null, extraMinutes: 450, totalMinutes: 450 });
  expect(parsePlannedTime("2d x", 8)).toBeUndefined();
  expect(parsePlanned("", 8)).toBeUndefined();
  expect(parsePlanned("40d", 8)).toBe(parseHours("40d", 8));
  expect(parsePlanned("40d", 6)).toBe(40 * 6 * 60); // the day length is a parameter, not env
});

test("pure.ts imports nothing, so browser bundles can use it", async () => {
  const { readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const text = readFileSync(join(import.meta.dirname, "../src/pure.ts"), "utf8");
  expect(text).not.toMatch(/^\s*(import|export)\b[^\n]*\bfrom\b/m);
  expect(text).not.toMatch(/process\.env|Bun\.|node:/);
});
