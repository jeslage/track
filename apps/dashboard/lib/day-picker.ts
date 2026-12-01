// Pure helpers for the date and time pickers. A calendar day is a zone-free `YYYY-MM-DD` key; the calendar widget gets
// browser Dates at noon (never read in any zone, so a DST day or the browser's zone can't shift them). What "today"
// is comes from the person's display zone, passed in as a key.
import { addMonths, isDayKey } from "@track/core/pure";

/** A day key as a Date at local noon, for the calendar widget only. */
export function dayToDate(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y!, m! - 1, d!, 12);
}

/** The day a calendar widget Date shows (its own calendar fields, not any zone). */
export function dateToDay(date: Date): string {
  return `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export type InputParts = { day: string; hour: number; minute: number } | undefined;

/** `YYYY-MM-DDTHH:mm` split into its parts; undefined for "" or anything else. */
export function splitInput(value: string): InputParts {
  const m = value.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/);
  if (!m || !isDayKey(m[1]!) || Number(m[2]) > 23 || Number(m[3]) > 59) return undefined;
  return { day: m[1]!, hour: Number(m[2]), minute: Number(m[3]) };
}

const pad = (n: number) => String(n).padStart(2, "0");

export const joinInput = (day: string, hour: number, minute: number) => `${day}T${pad(hour)}:${pad(minute)}`;

/** `value` held to `max` (both `YYYY-MM-DDTHH:mm`; the format sorts as text). No max, or "" , leaves it alone. */
export const clampInput = (value: string, max?: string) => (value && max && value > max ? max : value);

/** Minutes offered in the time select: every `step`, plus `current` when it is off the grid so it still shows. */
export function minuteOptions(current?: number, step = 5): number[] {
  const out = Array.from({ length: Math.ceil(60 / step) }, (_, i) => i * step);
  if (current !== undefined && !out.includes(current)) out.push(current);
  return out.sort((a, b) => a - b);
}

/** Hours (0–23) that are allowed on `day` given `max`: all of them, or up to the max's hour on the max's day. */
export function hourLimit(day: string, max?: string): number {
  const m = max ? splitInput(max) : undefined;
  return m && m.day === day ? m.hour : 23;
}

/** Latest minute allowed in `hour` on `day` given `max` (59 unless that is the max's own hour). */
export function minuteLimit(day: string, hour: number, max?: string): number {
  const m = max ? splitInput(max) : undefined;
  return m && m.day === day && m.hour === hour ? m.minute : 59;
}

/** Whether a (possibly empty) value is allowed under `max`. */
export const withinMax = (value: string, max?: string) => !value || !max || value <= max;

/** `YYYY-MM` → [year, month 1–12]. */
export function splitMonth(value: string): [number, number] | undefined {
  const m = value.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
  return m ? [Number(m[1]), Number(m[2])] : undefined;
}

export const joinMonth = (year: number, month: number) => `${String(year).padStart(4, "0")}-${pad(month)}`;

/** The month `n` months from a `YYYY-MM` value. */
export const shiftMonth = (value: string, n: number) => addMonths(`${value}-01`, n).slice(0, 7);

/** "Mon 5 Mar 2026, 14:30" style label for a datetime value, "" when empty. Zone-free: the value is already wall time. */
export function labelInput(value: string): string {
  const p = splitInput(value);
  if (!p) return "";
  const day = dayToDate(p.day).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return `${day}, ${pad(p.hour)}:${pad(p.minute)}`;
}

/** "November 2026" for a `YYYY-MM` value. */
export function labelMonth(value: string): string {
  const p = splitMonth(value);
  return p ? new Date(p[0], p[1] - 1, 1, 12).toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : "";
}
