import { billableAmount, dayKey, formatClock, type Zone } from "@track/core/pure";
import type { TimerEntry } from "./data";

type Cell = string | number | null | undefined;

/** One CSV field: RFC 4180 quoting, plus a guard so spreadsheets don't run text like `=SUM(...)` as a formula. */
export function csvCell(value: Cell): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** CSV text with CRLF line breaks and a UTF-8 BOM, so Excel reads umlauts correctly. */
export function toCsv(rows: Cell[][]): string {
  return `﻿${rows.map((r) => r.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

/** `1:05` for 65 minutes. Rounds to the minute. */
export function hoursMinutes(ms: number): string {
  const m = Math.round(ms / 60_000);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

export const CSV_HEADER = [
  "Date",
  "Start",
  "End",
  "Client",
  "Project key",
  "Project",
  "Description",
  "Tags",
  "Hours",
  "Duration",
];

export const MONEY_HEADER = ["Billable", "Rate", "Currency", "Amount"];

/** Billable yes/no, the hourly rate, its currency and the entry's amount (decimal; per entry, so the rows can differ from a project's total by a cent). */
function moneyCells(e: TimerEntry): Cell[] {
  if (!e.rate) return ["", "", "", ""];
  const billed = e.billable;
  return [
    billed ? "yes" : "no",
    (e.rate.cents / 100).toFixed(2),
    e.rate.currency,
    billed ? (billableAmount(e.durationMs, e.rate.cents) / 100).toFixed(2) : "0.00",
  ];
}

/**
 * The report's entries, one row each; Date, Start and End are on the clock of `zone` (the organization's, so every
 * export of a month reads the same). Hours are decimal (2 places); a running entry has an empty End.
 */
export function entriesCsv(entries: TimerEntry[], zone: Zone): string {
  // A report that has other people's time says whose it is; one that is only yours stays as it always was.
  const withPerson = entries.some((e) => e.person !== null);
  // Money columns only when some project has a rate (and you may see it), so other exports stay as they were.
  const withMoney = entries.some((e) => e.rate !== null);
  return toCsv([
    [...CSV_HEADER, ...(withMoney ? MONEY_HEADER : []), ...(withPerson ? ["Person"] : [])],
    ...entries.map((e) => [
      dayKey(zone, e.startedAt),
      formatClock(zone, e.startedAt),
      e.endedAt ? formatClock(zone, e.endedAt) : "",
      e.client,
      e.key,
      e.project,
      e.description,
      e.tags.join(", "),
      (e.durationMs / 3_600_000).toFixed(2),
      hoursMinutes(e.durationMs),
      ...(withMoney ? moneyCells(e) : []),
      ...(withPerson ? [e.person ?? "You"] : []),
    ]),
  ]);
}
