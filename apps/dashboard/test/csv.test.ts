import { describe, expect, test } from "bun:test";
import { csvCell, entriesCsv, hoursMinutes, toCsv } from "../lib/csv";
import type { TimerEntry } from "../lib/data";

describe("csvCell", () => {
  test("plain values stay as they are, empty ones are empty", () => {
    expect(csvCell("hello")).toBe("hello");
    expect(csvCell(1.5)).toBe("1.5");
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });
  test("commas, quotes and line breaks are quoted", () => {
    expect(csvCell("a, b")).toBe('"a, b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
  });
  test("formula-looking text gets a leading apostrophe", () => {
    expect(csvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("-2")).toBe("'-2");
    expect(csvCell("@cmd")).toBe("'@cmd");
  });
  test("numbers are not touched by the formula guard", () => {
    expect(csvCell(-2)).toBe("-2");
  });
});

describe("toCsv", () => {
  test("BOM, CRLF and a trailing newline", () => {
    expect(
      toCsv([
        ["a", "b"],
        ["1", "2"],
      ]),
    ).toBe("﻿a,b\r\n1,2\r\n");
  });
});

describe("hoursMinutes", () => {
  test("formats and rounds to the minute", () => {
    expect(hoursMinutes(65 * 60_000)).toBe("1:05");
    expect(hoursMinutes(0)).toBe("0:00");
    expect(hoursMinutes(59.6 * 60_000)).toBe("1:00");
  });
});

describe("entriesCsv", () => {
  const entry = (over: Partial<TimerEntry>): TimerEntry => ({
    id: "1",
    projectId: "p",
    clientId: "c",
    key: "DRM-1",
    project: "Website",
    client: "Dream, Inc",
    clientSlug: null,
    clientColor: null,
    description: 'Fix "header", footer',
    tags: ["dev", "ui"],
    own: true,
    person: null,
    startedAt: "2026-11-24T08:00:00.000Z",
    endedAt: "2026-11-24T09:30:00.000Z",
    durationMs: 90 * 60_000,
    running: false,
    billable: true,
    rate: null,
    ...over,
  });

  test("header plus one row per entry, with awkward text escaped", () => {
    const lines = entriesCsv([entry({})], "Europe/Berlin")
      .replace("﻿", "")
      .trimEnd()
      .split("\r\n");
    expect(lines[0]).toBe("Date,Start,End,Client,Project key,Project,Description,Tags,Hours,Duration");
    expect(lines[1]).toBe(
      '2026-11-24,09:00,10:30,"Dream, Inc",DRM-1,Website,"Fix ""header"", footer","dev, ui",1.50,1:30',
    );
  });

  test("rates add money columns: billable, rate, currency and the entry's amount", () => {
    const rate = { cents: 9000, currency: "EUR" };
    const lines = entriesCsv([entry({ rate }), entry({ rate, billable: false })], "Europe/Berlin")
      .replace("﻿", "")
      .trimEnd()
      .split("\r\n");
    expect(lines[0]).toBe(
      "Date,Start,End,Client,Project key,Project,Description,Tags,Hours,Duration,Billable,Rate,Currency,Amount",
    );
    expect(lines[1].endsWith(",1:30,yes,90.00,EUR,135.00")).toBe(true);
    expect(lines[2].endsWith(",1:30,no,90.00,EUR,0.00")).toBe(true);
  });

  test("a running entry has an empty end", () => {
    const line = entriesCsv([entry({ endedAt: null, running: true })], "Europe/Berlin").split("\r\n")[1];
    expect(line.startsWith("2026-11-24,09:00,,")).toBe(true);
  });

  test("dates and times are on the clock of the zone it is given, not the machine's", () => {
    const line = (zone: string) => entriesCsv([entry({})], zone).split("\r\n")[1];
    expect(line("America/New_York").startsWith("2026-11-24,03:00,04:30,")).toBe(true);
    expect(line("Asia/Tokyo").startsWith("2026-11-24,17:00,18:30,")).toBe(true);
    // 23:30 on 24 November in New York is the 25th in Berlin
    const late = entry({ startedAt: "2026-11-25T04:30:00.000Z", endedAt: "2026-11-25T05:00:00.000Z" });
    expect(entriesCsv([late], "America/New_York").split("\r\n")[1].startsWith("2026-11-24,23:30,00:00,")).toBe(true);
    expect(entriesCsv([late], "Europe/Berlin").split("\r\n")[1].startsWith("2026-11-25,05:30,06:00,")).toBe(true);
  });

  test("no entries gives only the header", () => {
    expect(entriesCsv([], "Europe/Berlin").trimEnd().split("\r\n")).toHaveLength(1);
  });
});
