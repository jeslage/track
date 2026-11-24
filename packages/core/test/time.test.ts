import { expect, test } from "bun:test";
import { formatDuration, parseAt, parseDuration } from "../src/time";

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
  expect(formatDuration(30_000)).toBe("<1m");
  expect(formatDuration(90 * 60_000)).toBe("1h 30m");
});
