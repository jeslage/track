import { describe, expect, test } from "bun:test";
import { intlTag, isLocale, negotiateLocale, pickLocale } from "../src/locales";

describe("locales", () => {
  test("negotiates by quality and base language", () => {
    expect(negotiateLocale("de-AT,de;q=0.9,en;q=0.8")).toBe("de");
    expect(negotiateLocale("fr,en;q=0.5")).toBe("en");
    expect(negotiateLocale("en;q=0.4,de;q=0.9")).toBe("de");
    expect(negotiateLocale("fr,ja")).toBeUndefined();
    expect(negotiateLocale("de;q=0")).toBeUndefined();
    expect(negotiateLocale(null)).toBeUndefined();
  });

  test("order: stored, cookie, browser, default", () => {
    expect(pickLocale("en", "de", "de")).toBe("en");
    expect(pickLocale(undefined, "de", "en")).toBe("de");
    expect(pickLocale(undefined, "xx", "de")).toBe("de");
    expect(pickLocale(undefined, undefined, "fr")).toBe("en");
  });

  test("rejects unknown codes", () => {
    expect(isLocale("de")).toBe(true);
    expect(isLocale("")).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });
});

test("English dates keep their en-GB form, other languages use their own code", () => {
  expect(intlTag("en")).toBe("en-GB");
  expect(intlTag("de")).toBe("de");
});
