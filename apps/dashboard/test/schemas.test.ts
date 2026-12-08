import { describe, expect, test } from "bun:test";
import { translatorFor } from "../lib/messages";
import {
  firstValues,
  historyFilters,
  historyParams,
  pageParams,
  periodParams,
  projectListParams,
  projectTabParam,
  reportParams,
} from "../lib/schemas";
import { validationText } from "../lib/validation";

describe("periodParams", () => {
  test("defaults to week without a date", () => {
    expect(periodParams.parse({})).toEqual({ range: "week" });
  });
  test("accepts month and a real date", () => {
    expect(periodParams.parse({ range: "month", date: "2026-11-24" })).toEqual({ range: "month", date: "2026-11-24" });
  });
  test("rejects unknown ranges, malformed and impossible dates", () => {
    expect(periodParams.safeParse({ range: "year" }).success).toBe(false);
    expect(periodParams.safeParse({ date: "24-11-2026" }).success).toBe(false);
    expect(periodParams.safeParse({ date: "2026-02-30" }).success).toBe(false);
  });
  test("rejects years below 100, which Date.UTC would read as 19xx", () => {
    expect(periodParams.safeParse({ date: "0050-01-01" }).success).toBe(false);
    expect(periodParams.safeParse({ date: "0001-01-01" }).success).toBe(false);
    expect(historyParams.safeParse({ from: "0050-01-01" }).success).toBe(false);
  });
});

describe("historyFilters / historyParams", () => {
  test("everything is optional and empty by default", () => {
    expect(historyFilters.parse({})).toEqual({ from: "", to: "", client: "", project: "" });
    expect(historyParams.parse({}).page).toBe(1);
  });
  test("an old ?sort= / ?dir= is ignored (the timeline has a fixed order)", () => {
    const r = historyParams.parse({ sort: "duration", dir: "asc" });
    expect("sort" in r || "dir" in r).toBe(false);
  });
  test("empty strings from a form are allowed", () => {
    expect(historyFilters.safeParse({ from: "", to: "", client: "", project: "" }).success).toBe(true);
  });
  test("from after to is an error on the `to` field", () => {
    const r = historyFilters.safeParse({ from: "2026-11-10", to: "2026-11-01" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["to"]);
  });
  test("a single bound is fine, equal bounds are fine", () => {
    expect(historyFilters.safeParse({ from: "2026-11-10" }).success).toBe(true);
    expect(historyFilters.safeParse({ from: "2026-11-10", to: "2026-11-10" }).success).toBe(true);
  });
  test("malformed dates are rejected", () => {
    expect(historyFilters.safeParse({ from: "yesterday" }).success).toBe(false);
  });
  test("page is a positive integer", () => {
    expect(historyParams.parse({ page: "3" }).page).toBe(3);
    for (const page of ["0", "-1", "1.5", "abc"]) expect(historyParams.safeParse({ page }).success).toBe(false);
  });
});

describe("pageParams", () => {
  test("defaults to page 1, accepts positive integers, rejects the rest", () => {
    expect(pageParams.parse({}).page).toBe(1);
    expect(pageParams.parse({ page: "2" }).page).toBe(2);
    expect(pageParams.safeParse({ page: "0" }).success).toBe(false);
  });
});

describe("reportParams", () => {
  test("accepts a client code and a month", () => {
    expect(reportParams.parse({ client: " DRM ", month: "2026-11" })).toEqual({ client: "DRM", month: "2026-11" });
    expect(reportParams.safeParse({ client: "all", month: "2026-01" }).success).toBe(true);
  });
  test("requires a client", () => {
    const r = reportParams.safeParse({ client: "", month: "2026-11" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["client"]);
  });
  test("missing params give message keys, readable in each language", async () => {
    const r = reportParams.safeParse({});
    const messages = r.error?.issues.map((i) => i.message);
    expect(messages).toEqual(["validation.chooseClient", "validation.month"]);
    const en = (await translatorFor("en"))("validation");
    const de = (await translatorFor("de"))("validation");
    expect(messages?.map((m) => validationText(en, m))).toEqual(["Choose a client", "Use a month like 2026-11"]);
    expect(messages?.map((m) => validationText(de, m))).toEqual([
      "Wähle einen Kunden",
      "Gib einen Monat wie 2026-11 an",
    ]);
  });
  test("a message that is not a key is shown as it is, and the notes limit fills its number", async () => {
    const de = (await translatorFor("de"))("validation");
    expect(validationText(de, "Something from core")).toBe("Something from core");
    expect(validationText(de, "validation.notesTooLong")).toBe("Die Notizen dürfen höchstens 10.000 Zeichen lang sein");
  });
  test("rejects malformed months", () => {
    for (const month of ["2026-13", "2026-00", "2026-1", "202611", "nov", ""]) {
      expect(reportParams.safeParse({ client: "DRM", month }).success).toBe(false);
    }
  });
});

describe("firstValues", () => {
  test("takes the first value of repeated params and drops undefined", () => {
    expect(firstValues({ a: ["1", "2"], b: "x", c: undefined })).toEqual({ a: "1", b: "x" });
  });
});

describe("projectTabParam", () => {
  test("knows the team tab, and anything else falls back to the overview", () => {
    expect(projectTabParam.parse("team")).toBe("team");
    expect(projectTabParam.parse("entries")).toBe("entries");
    expect(projectTabParam.parse("nonsense")).toBe("overview");
    expect(projectTabParam.parse(undefined)).toBe("overview");
  });
});

describe("projectListParams", () => {
  test("no client means all", () => {
    expect(projectListParams.parse({}).client).toBe("");
  });
  test("trims the client", () => {
    expect(projectListParams.parse({ client: " MA " }).client).toBe("MA");
  });
});
