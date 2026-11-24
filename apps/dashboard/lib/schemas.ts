import { z } from "zod";

// Shared by the forms (client) and the pages / route handlers (server).
// Empty string means "not set" for form fields, so every field is a plain string.

/** `YYYY-MM-DD`, a real calendar date. */
const isoDate = z.iso.date("Use a valid date, YYYY-MM-DD");
const optionalDate = z.union([z.literal(""), isoDate]);

/** `YYYY-MM`. */
export const month = z
  .string({ error: "Use a month like 2026-11" })
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use a month like 2026-11");

const fromBeforeTo = (v: { from: string; to: string }) => !v.from || !v.to || v.from <= v.to;
const fromBeforeToIssue = { message: "Must not be before the start date", path: ["to"] };

export const periodParams = z.object({
  range: z.enum(["week", "month"]).default("week"),
  date: isoDate.optional(),
});

/** `?page=` on its own, for pages without filters. */
export const pageParams = z.object({ page: z.coerce.number().int().min(1).default(1) });

const historyBase = z.object({
  from: optionalDate.default(""),
  to: optionalDate.default(""),
  client: z.string().trim().default(""),
  project: z.string().trim().default(""),
});

/** The /timers filter form. */
export const historyFilters = historyBase.refine(fromBeforeTo, fromBeforeToIssue);
export type HistoryFilters = z.output<typeof historyFilters>;
export type HistoryFiltersInput = z.input<typeof historyFilters>;

/** The /timers URL: the filters plus the page number. */
export const historyParams = historyBase
  .extend({ page: z.coerce.number().int().min(1).default(1) })
  .refine(fromBeforeTo, fromBeforeToIssue);

/** The /reports form, URL and export query. `client` is a client code (or id), or `all`. */
export const reportParams = z.object({
  client: z.string({ error: "Choose a client" }).trim().min(1, "Choose a client"),
  month,
});
export type ReportParams = z.infer<typeof reportParams>;

/** Flatten a Next `searchParams` record (string | string[] | undefined) to the first value of each key. */
export function firstValues(params: Record<string, string | string[] | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    const value = Array.isArray(v) ? v[0] : v;
    if (value !== undefined) out[k] = value;
  }
  return out;
}
