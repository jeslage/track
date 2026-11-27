import { formatDate } from "./buckets";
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

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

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

/** The report's entries, one row each. Hours are decimal (2 places); a running entry has an empty End. */
export function entriesCsv(entries: TimerEntry[]): string {
  // A report that has other people's time says whose it is; one that is only yours stays as it always was.
  const withPerson = entries.some((e) => e.person !== null);
  return toCsv([
    withPerson ? [...CSV_HEADER, "Person"] : CSV_HEADER,
    ...entries.map((e) => [
      formatDate(new Date(e.startedAt)),
      hhmm(e.startedAt),
      e.endedAt ? hhmm(e.endedAt) : "",
      e.client,
      e.key,
      e.project,
      e.description,
      e.tags.join(", "),
      (e.durationMs / 3_600_000).toFixed(2),
      hoursMinutes(e.durationMs),
      ...(withPerson ? [e.person ?? "You"] : []),
    ]),
  ]);
}
