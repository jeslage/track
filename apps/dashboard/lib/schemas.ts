import {
  cleanProperties,
  INVITABLE_ROLES,
  isCurrency,
  isDayKey,
  isZone,
  MAX_NOTES_LENGTH,
  parsePlanned,
  parseRate,
  parseZonedInput,
  propertiesError,
} from "@track/core/pure";
import { z } from "zod";
import { isLocale } from "@/lib/locales";
import { isTheme } from "@/lib/themes";

// Shared by the forms (client) and the pages / route handlers (server).
// Empty string means "not set" for form fields, so every field is a plain string.

/** `YYYY-MM-DD`, a real calendar date. */
// `isDayKey` too: zod accepts years 0001-0099, which the zone helpers (like `Date.UTC`) would read as 19xx.
const isoDate = z.iso.date("Use a valid date, YYYY-MM-DD").refine(isDayKey, "Use a valid date, YYYY-MM-DD");
const optionalDate = z.union([z.literal(""), isoDate]);

/** A `datetime-local` value, on the viewer's clock (the action reads it in their zone): `YYYY-MM-DDTHH:mm`. */
const localDateTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Use a date and time")
  .refine((v) => parseZonedInput("UTC", v) !== undefined, "Use a real date and time");
const optionalDateTime = z.union([z.literal(""), localDateTime]);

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

/** `?tab=` of the client and project detail pages. */
export const clientTabs = ["overview", "projects", "entries", "reports", "team"] as const;
export const projectTabs = ["overview", "entries", "team"] as const;
export const clientTabParam = z.enum(clientTabs).catch("overview");
export const projectTabParam = z.enum(projectTabs).catch("overview");

/** `?page=` on its own, for pages without filters. */
export const pageParams = z.object({ page: z.coerce.number().int().min(1).default(1) });

const historyBase = z.object({
  from: optionalDate.default(""),
  to: optionalDate.default(""),
  client: z.string().trim().default(""),
  project: z.string().trim().default(""),
});

/** The /entries filter form. */
export const historyFilters = historyBase.refine(fromBeforeTo, fromBeforeToIssue);
export type HistoryFilters = z.output<typeof historyFilters>;
export type HistoryFiltersInput = z.input<typeof historyFilters>;

/** The /entries URL: the filters plus the page number (the timeline has a fixed order, so no `sort`; an old one is ignored). */
export const historyParams = historyBase
  .extend({
    page: z.coerce.number().int().min(1).default(1),
  })
  .refine(fromBeforeTo, fromBeforeToIssue);

/** `?client=` of the project overview: a client code (or id), `none` for projects without a client, empty for all. */
export const projectListParams = z.object({ client: z.string().trim().default("") });
export const NO_CLIENT = "none";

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

/** Start a timer. `project` is a key (MA-1) or name. */
export const startTimerInput = z.object({
  project: z.string().trim().min(1, "Choose a project"),
  description: z.string().trim().max(500, "Keep it under 500 characters"),
});
export type StartTimerInput = z.infer<typeof startTimerInput>;

/** Stop a timer; `at` (when work actually ended) is empty for "now". `id` guards against a stale page. */
export const stopTimerInput = z.object({ id: z.string().min(1), at: optionalDateTime });
export type StopTimerInput = z.infer<typeof stopTimerInput>;

/** Stop the running timer (at `at`, default now) and start another. */
export const switchTimerInput = startTimerInput.extend({ at: optionalDateTime });
export type SwitchTimerInput = z.infer<typeof switchTimerInput>;

const requiredDateTime = (message: string) => z.string().min(1, message).pipe(localDateTime);
const endNotBeforeStart = (v: { start: string; end: string }) => !v.end || v.end >= v.start; // wall times in one zone sort as text
const endIssue = { message: "Must not be before the start", path: ["end"] };

const entryBase = z.object({
  /** A project key (MA-1) or name. */
  project: z.string().trim().min(1, "Choose a project"),
  description: z.string().trim().max(500, "Keep it under 500 characters"),
  start: requiredDateTime("Enter a start time"),
  /** Empty for a running timer. */
  end: optionalDateTime,
});

/** The entry form when editing (a running entry has no end). */
export const entryForm = entryBase.refine(endNotBeforeStart, endIssue);
export type EntryForm = z.infer<typeof entryForm>;

/** A finished entry added by hand. */
export const addEntryInput = entryBase
  .extend({ end: requiredDateTime("Enter an end time") })
  .refine(endNotBeforeStart, endIssue);
export type AddEntryInput = z.infer<typeof addEntryInput>;

export const editEntryInput = entryBase.extend({ id: z.string().min(1) }).refine(endNotBeforeStart, endIssue);
export type EditEntryInput = z.infer<typeof editEntryInput>;

/** Anything that takes just an id: delete, restore (undo), archive. */
export const entryIdInput = z.object({ id: z.string().min(1) });
export type EntryIdInput = z.infer<typeof entryIdInput>;

export const idInput = entryIdInput;

const clientCode = z
  .string()
  .trim()
  .regex(/^$|^\p{L}[\p{L}\p{N}]{1,2}$/u, "Use 2-3 letters or digits, starting with a letter");

/** An hourly rate as typed; the shape is core's grammar. Empty = none. */
const rateField = z
  .string()
  .trim()
  .max(12, "Too long")
  .refine((v) => !v || parseRate(v) !== undefined, "Enter a rate like 85 or 85.50");

/** Free key/value pairs. Empty rows are dropped by the action; the rules are core's (`propertiesError`). */
const propertiesField = z.array(z.object({ key: z.string(), value: z.string() })).superRefine((list, ctx) => {
  const problem = propertiesError(cleanProperties(list));
  if (problem) ctx.addIssue({ code: "custom", message: problem });
});

/** Client form. An empty code (or color) is suggested when creating. */
/** Notes are Markdown from the editor; empty = none. The cap is core's. */
const notesField = z
  .string()
  .trim()
  .max(MAX_NOTES_LENGTH, `Keep the notes under ${MAX_NOTES_LENGTH.toLocaleString("en-US")} characters`);

const clientFields = z.object({
  name: z.string().trim().min(1, "Enter a name").max(100, "Keep it under 100 characters"),
  code: clientCode,
  /** A palette name, or empty. */
  color: z.string().trim(),
  notes: notesField,
  /** ISO code like EUR, or empty. */
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => !v || isCurrency(v), "Use a currency code like EUR or USD"),
  /** Default hourly rate ("85", "85.50"), or empty. */
  rate: rateField,
  properties: propertiesField,
});
const rateNeedsCurrency = (v: { rate: string; currency: string }) => !v.rate || !!v.currency;
const rateNeedsCurrencyIssue = { message: "Choose a currency for the rate", path: ["currency"] };
export const clientForm = clientFields.refine(rateNeedsCurrency, rateNeedsCurrencyIssue);
export type ClientForm = z.infer<typeof clientForm>;
export const updateClientInput = clientFields
  .extend({ id: z.string().min(1) })
  .refine(rateNeedsCurrency, rateNeedsCurrencyIssue);
export type UpdateClientInput = z.infer<typeof updateClientInput>;

/** Project form. `client` is a client id, or empty for none. */
export const projectForm = z.object({
  name: z.string().trim().min(1, "Enter a name").max(100, "Keep it under 100 characters"),
  client: z.string(),
  /** Planned time ("40", "7.5", "7:30", "5d", "2d 4h"); empty = no budget. The shape is core's grammar. */
  planned: z
    .string()
    .trim()
    .max(16, "Too long")
    .refine((v) => !v || parsePlanned(v, 8) !== undefined, "Enter hours or days, e.g. 40, 7:30, 5d or 2d 4h"),
  /** Hourly rate overriding the client's; empty = the client's. */
  rate: rateField,
  /** Whether time on the project is billed. */
  billable: z.boolean(),
  notes: notesField,
  properties: propertiesField,
});
export type ProjectForm = z.infer<typeof projectForm>;
export const updateProjectInput = projectForm.extend({ id: z.string().min(1) });
export type UpdateProjectInput = z.infer<typeof updateProjectInput>;

export const archiveProjectInput = z.object({ id: z.string().min(1), archived: z.boolean() });
export type ArchiveProjectInput = z.infer<typeof archiveProjectInput>;

/**
 * Delete a project. `mergeInto` (a project id, or empty) moves its entries there first; without it the entries are
 * deleted too, which needs the typed phrase (the server checks it against the real entry count).
 */
export const deleteProjectInput = z.object({ id: z.string().min(1), mergeInto: z.string(), confirm: z.string() });
export type DeleteProjectInput = z.infer<typeof deleteProjectInput>;

/** Sign in with the owner's account. */
export const signInForm = z.object({
  email: z.string().trim().pipe(z.email("Enter your email address")),
  password: z.string().min(1, "Enter your password"),
});
export type SignInForm = z.infer<typeof signInForm>;

/** The first sign-up, which makes the owner (Better Auth needs at least 8 characters). */
export const setupForm = signInForm.extend({
  /** From the server's log; only asked for on a server other people can reach. */
  setupCode: z.string().trim().max(200).optional(),
  name: z.string().trim().min(1, "Enter your name").max(100, "Keep it under 100 characters"),
  password: z.string().min(8, "Use at least 8 characters").max(128, "Use at most 128 characters"),
});
export type SetupForm = z.infer<typeof setupForm>;

/** The code a `track login` shows (letters and digits, spaces or a dash allowed). */
export const deviceCodeForm = z.object({
  code: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s-]/g, "").toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9]{6,12}$/, "Enter the code shown in your terminal")),
});
export type DeviceCodeForm = z.input<typeof deviceCodeForm>;

/** Revoking one of the owner's logins (by its id, never its token). */
export const revokeDeviceInput = z.object({ id: z.string().min(1) });
export type RevokeDeviceInput = z.infer<typeof revokeDeviceInput>;
export const revokeOthersInput = z.object({});

// Members and invitations (the Members page, /invite/<id>, and a project's team).

/** An invitation: who, and the role they get. */
export const inviteForm = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  role: z.enum(INVITABLE_ROLES),
});
export type InviteForm = z.infer<typeof inviteForm>;

/** Joining through an invitation link (the email comes from the invitation). */
export const joinForm = z.object({
  name: z.string().trim().min(1, "Enter your name").max(100, "Keep it under 100 characters"),
  password: z.string().min(8, "Use at least 8 characters").max(128, "Use at most 128 characters"),
});
export type JoinForm = z.infer<typeof joinForm>;

export const invitationIdInput = z.object({ id: z.string().min(1) });
export const memberIdInput = z.object({ userId: z.string().min(1) });
export const changeRoleInput = z.object({ userId: z.string().min(1), role: z.enum(INVITABLE_ROLES) });
export type ChangeRoleInput = z.infer<typeof changeRoleInput>;

/** A person on a project: a lead, or an ordinary member. */
export const assignInput = z.object({
  projectId: z.string().min(1),
  userId: z.string().min(1),
  role: z.enum(["lead", "member"]),
});
export type AssignInput = z.infer<typeof assignInput>;
export const unassignInput = z.object({ projectId: z.string().min(1), userId: z.string().min(1) });
export type UnassignInput = z.infer<typeof unassignInput>;

/** Many assignments of one person at once (the member page): a role per client or project, `null` takes them off. */
const roleOrNone = z.enum(["lead", "member"]).nullable();
export const assignmentsInput = z.object({
  userId: z.string().min(1),
  clients: z.record(z.string().min(1), roleOrNone).refine((r) => Object.keys(r).length <= 2000),
  projects: z.record(z.string().min(1), roleOrNone).refine((r) => Object.keys(r).length <= 2000),
});
export type AssignmentsInput = z.infer<typeof assignmentsInput>;

/** A person working for a client: a lead (may create projects there) or an ordinary member. */
export const assignClientInput = z.object({
  clientId: z.string().min(1),
  userId: z.string().min(1),
  role: z.enum(["lead", "member"]),
});
export type AssignClientInput = z.infer<typeof assignClientInput>;
export const unassignClientInput = z.object({ clientId: z.string().min(1), userId: z.string().min(1) });
export type UnassignClientInput = z.infer<typeof unassignClientInput>;

// Your account (Settings).

export const profileForm = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter your name")
    .max(100, "Keep it under 100 characters")
    // the server refuses these too: control and zero-width characters make a name that shows as nothing
    .refine(
      (v) => !/[\p{Cc}\p{Zl}\p{Zp}\u200b\u200c\u200e\u200f\u2060\ufeff]/u.test(v),
      "Use letters, digits or symbols only",
    )
    .refine((v) => /[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(v), "Use at least one letter or digit"),
});
export type ProfileForm = z.infer<typeof profileForm>;

// Time zones (Settings > Preferences).

/** A zone name; empty means "automatic" (the browser's or the device's) where that is allowed. */
export const zoneInput = z.object({
  zone: z.union([z.literal(""), z.string().refine(isZone, "Choose a time zone from the list")]),
});
export type ZoneInput = z.infer<typeof zoneInput>;

// Color theme (Settings > Preferences).
export const themeInput = z.object({
  theme: z.string().refine(isTheme, "Choose a theme from the list"),
});
export type ThemeInput = z.infer<typeof themeInput>;

// Language (Settings > Preferences). Empty = automatic (the browser's).
export const localeInput = z.object({
  locale: z.string().refine((v) => v === "" || isLocale(v), "Choose a language from the list"),
});
export type LocaleInput = z.infer<typeof localeInput>;

// Forgot and reset password (mail).

export const forgotForm = z.object({ email: z.string().trim().toLowerCase().email("Enter a valid email address") });
export type ForgotForm = z.infer<typeof forgotForm>;

export const resetPasswordForm = z
  .object({
    password: z.string().min(8, "Use at least 8 characters").max(128, "Use at most 128 characters"),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "The two passwords differ", path: ["confirm"] });
export type ResetPasswordForm = z.infer<typeof resetPasswordForm>;
