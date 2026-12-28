import { expect, test } from "bun:test";
import { formatDay } from "@track/core/pure";
import { LOCALES } from "@track/shared/locales";
import { calendarLocale } from "../src/lib/date-locale";

// 2026-03-05 23:30 UTC is already the 6th in Berlin and Auckland, still the 5th in UTC: the zone decides the day, the locale the words.
const at = new Date("2026-03-05T23:30:00Z");

test("every language has a calendar locale", () => {
  for (const { code } of LOCALES) expect(calendarLocale(code).code).toStartWith(code);
  expect(calendarLocale("xx").code).toBe("en-GB");
});

test("formatDay: zone picks the day, locale the words", () => {
  expect(formatDay("Europe/Berlin", at)).toBe("6 Mar 2026");
  expect(formatDay("UTC", at)).toBe("5 Mar 2026");
  expect(formatDay("Europe/Berlin", at, { month: "long" }, "de")).toBe("6. März 2026");
  expect(formatDay("Pacific/Auckland", at, { month: "long" }, "de")).toBe("6. März 2026");
});
