/**
 * Client-safe core: pure functions with no imports at all (no db, no node, no env), so browser bundles can use
 * them through `@track/core/pure` and a form can never disagree with the server about a rule. A test keeps this file
 * import-free. `@track/core` re-exports everything here.
 */

/** "1h30", "90m", "2h", "45" (minutes) → milliseconds. */
export function parseDuration(input: string): number | undefined {
  const m = input.trim().match(/^(?:(\d+(?:\.\d+)?)h)?\s*(?:(\d+)m?)?$/i);
  if (!m || (!m[1] && !m[2])) return undefined;
  return Math.round((Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0)) * 60_000);
}

/**
 * Compact unit symbols for the languages we ship. Fixed on purpose: `Intl`'s narrow units come from the platform's
 * ICU data, which differs (macOS "1h 05min", the Linux image "1 Std. 05 Min."), so the same page would read
 * differently in development and in production. Other tags fall back to `Intl`.
 */
const UNIT_SYMBOLS: Record<string, { h: string; m: string }> = {
  en: { h: "h", m: "m" },
  de: { h: "h", m: "min" },
};

/** Unit formatters for one language tag: hours, minutes and two-digit minutes (the "05" in "1h 05m"). */
function unitFormats(tag: string) {
  const symbols = UNIT_SYMBOLS[tag.split("-")[0].toLowerCase()];
  if (symbols) {
    const digits = new Intl.NumberFormat(tag);
    const two = new Intl.NumberFormat(tag, { minimumIntegerDigits: 2 });
    return {
      h: { format: (n: number) => `${digits.format(n)}${symbols.h}` },
      m: { format: (n: number) => `${digits.format(n)}${symbols.m}` },
      mm: { format: (n: number) => `${two.format(n)}${symbols.m}` },
    };
  }
  const unit = (u: "hour" | "minute", minimumIntegerDigits = 1) =>
    new Intl.NumberFormat(tag, { style: "unit", unit: u, unitDisplay: "narrow", minimumIntegerDigits });
  return { h: unit("hour"), m: unit("minute"), mm: unit("minute", 2) };
}

/**
 * 5_400_000 → "1h 30m"; zero → "0m"; under a minute → "<1m". With an `Intl` language tag the units are the
 * language's own ("de": "1h 30min"); without one the output is the fixed English form the CLI and mail use.
 */
export function formatDuration(ms: number, tag?: string): string {
  const minutes = Math.floor(ms / 60_000);
  const f = tag ? unitFormats(tag) : undefined;
  if (ms <= 0) return f ? f.m.format(0) : "0m";
  if (minutes < 1) return f ? `<${f.m.format(1)}` : "<1m";
  const h = Math.floor(minutes / 60);
  if (!f) return h ? `${h}h ${String(minutes % 60).padStart(2, "0")}m` : `${minutes}m`;
  return h ? `${f.h.format(h)} ${f.mm.format(minutes % 60)}` : f.m.format(minutes);
}

/** Planned time for people: 2400 → "40h", 450 → "7h 30m", 6 → "6m". Takes a language tag like `formatDuration`. */
export function formatHours(minutes: number, tag?: string): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const f = tag ? unitFormats(tag) : undefined;
  const parts = [h && (f ? f.h.format(h) : `${h}h`), m && (f ? f.m.format(m) : `${m}m`)].filter(Boolean);
  return parts.join(" ") || (f ? f.m.format(0) : "0m");
}

/** A planned time, split the way people wrote it. `days` is null when no days were given ("7:30", "40"). */
export type PlannedTime = { days: number | null; extraMinutes: number; totalMinutes: number };

const DAYS = /^(\d+(?:[.,]\d+)?)\s*d(?:ays?)?(?:\s+(.+)|(?=\d)(.+))?$/i;

/** Hours without days: "7:30", "7.5", "7,5", "40", "7h30", "90m" → minutes. */
function parseClock(input: string): number | undefined {
  const text = input.trim().replace(",", ".");
  const clock = text.match(/^(\d+):([0-5]\d)$/);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  if (/^\d+(\.\d+)?$/.test(text)) return Math.round(Number(text) * 60);
  const ms = parseDuration(text);
  return ms === undefined ? undefined : Math.round(ms / 60_000);
}

/**
 * The one grammar for planned time (CLI, dashboard form and server all use it). Hours: "40", "7.5", "7,5", "7:30",
 * "7h30". Working days (not 24h): "40d", "5 days", "2d 4h", with a day of `hoursPerDay`. undefined if unparseable.
 */
export function parsePlannedTime(input: string, hoursPerDay: number): PlannedTime | undefined {
  const text = input.trim();
  const days = text.match(DAYS);
  if (!days) {
    const minutes = parseClock(text);
    return minutes === undefined ? undefined : { days: null, extraMinutes: minutes, totalMinutes: minutes };
  }
  const rest = days[2] ?? days[3];
  const extraMinutes = rest === undefined ? 0 : parseClock(rest);
  if (extraMinutes === undefined) return undefined;
  const count = Number(days[1].replace(",", "."));
  return { days: count, extraMinutes, totalMinutes: Math.round(count * hoursPerDay * 60) + extraMinutes };
}

/** Whole minutes of a planned time; see `parsePlannedTime`. */
export const parsePlanned = (input: string, hoursPerDay: number): number | undefined =>
  parsePlannedTime(input, hoursPerDay)?.totalMinutes;

/** Highest hourly rate accepted, in minor units (100 000.00). */
export const MAX_RATE_CENTS = 10_000_000;

/**
 * Whether `code` is an ISO 4217 currency with two decimals (EUR, USD, GBP, ...). Rates are stored in hundredths, so
 * currencies with other decimals (JPY, KWD) are refused rather than shown wrong.
 */
export function isCurrency(code: string): boolean {
  // The list is fixed (ISO 4217), not read from `Intl`: its decimals differ between runtimes (HUF is 0 in Node's ICU
  // and 2 in Bun), and the app, the CLI and the server must agree on what a rate means.
  return /^[A-Z]{3}$/.test(code) && !NOT_TWO_DECIMALS.has(code);
}

/** ISO 4217 currencies whose minor unit is not 1/100: none, three or four decimals. */
const NOT_TWO_DECIMALS = new Set(
  "BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX UYI VND VUV XAF XOF XPF BHD IQD JOD KWD LYD OMR TND CLF UYW".split(" "),
);

/** Common currencies for pickers (all two-decimal, a test checks `isCurrency`). The CLI and API accept any other ISO code. */
export const CURRENCIES: { code: string; name: string }[] = [
  { code: "EUR", name: "Euro" },
  { code: "USD", name: "US dollar" },
  { code: "GBP", name: "British pound" },
  { code: "CHF", name: "Swiss franc" },
  { code: "CAD", name: "Canadian dollar" },
  { code: "AUD", name: "Australian dollar" },
  { code: "NZD", name: "New Zealand dollar" },
  { code: "SEK", name: "Swedish krona" },
  { code: "NOK", name: "Norwegian krone" },
  { code: "DKK", name: "Danish krone" },
  { code: "PLN", name: "Polish zloty" },
  { code: "CZK", name: "Czech koruna" },
  { code: "HUF", name: "Hungarian forint" },
  { code: "RON", name: "Romanian leu" },
  { code: "TRY", name: "Turkish lira" },
  { code: "INR", name: "Indian rupee" },
  { code: "SGD", name: "Singapore dollar" },
  { code: "HKD", name: "Hong Kong dollar" },
  { code: "ZAR", name: "South African rand" },
  { code: "BRL", name: "Brazilian real" },
  { code: "MXN", name: "Mexican peso" },
];

/** An hourly rate as people write it ("85", "85.5", "85,50") → cents. undefined if unparseable, 0 or too high. */
export function parseRate(input: string): number | undefined {
  const text = input.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return undefined;
  const cents = Math.round(Number(text) * 100);
  return cents >= 1 && cents <= MAX_RATE_CENTS ? cents : undefined;
}

/** Cents → "85.50", for form fields (no currency symbol). */
export const rateInput = (cents: number | null | undefined): string => (cents == null ? "" : (cents / 100).toFixed(2));

/** 8550, "EUR" → "€85.50" (the `locale` only changes the separators; default English). */
export function formatMoney(cents: number, currency: string, locale = "en"): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(cents / 100);
}

/** The rate that applies: the project's own, else its client's. null when none, or no currency to put it in. */
export function effectiveRate(
  project: { rateCents: number | null },
  client: { rateCents: number | null; currency: string | null } | null | undefined,
): { cents: number; currency: string } | null {
  const cents = project.rateCents ?? client?.rateCents ?? null;
  if (cents === null || !client?.currency) return null;
  return { cents, currency: client.currency };
}

/** Money for a tracked time at an hourly rate, in cents. Sum the time first, then call this once, so rounding can't drift. */
export const billableAmount = (ms: number, rateCents: number): number => Math.round((ms / 3_600_000) * rateCents);

/** What a user types to confirm deleting a project together with its entries (`removeProject` with `withEntries`). */
export const DELETE_PROJECT_PHRASE = "delete project";

/** Whether `typed` is the confirmation phrase (ignores case and surrounding spaces). */
export const isDeleteProjectPhrase = (typed: string | undefined | null) =>
  (typed ?? "").trim().toLowerCase() === DELETE_PROJECT_PHRASE;

/** Organization-wide roles. What each may do is `permissionsForRole` (core, `roles.ts`). */
export const ROLES = ["owner", "admin", "member"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
};

/** The roles an invitation can offer (nobody is invited as owner). */
export const INVITABLE_ROLES = ["admin", "member"] as const;

// ---- Time zones -------------------------------------------------------------------------------------------------
// Times are stored as UTC instants. A "day" only exists in a zone, so everything that cuts days, weeks or months takes
// an IANA zone name ("Europe/Berlin") and works on day keys ("YYYY-MM-DD"), not on Dates that mean "local midnight".

/** An IANA zone name such as "Europe/Berlin". */
export type Zone = string;

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(zone: Zone): Intl.DateTimeFormat {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formatters.set(zone, f);
  }
  return f;
}

/** Whether `name` is a zone this runtime knows. */
export function isZone(name: unknown): name is Zone {
  if (typeof name !== "string" || !name.trim()) return false;
  try {
    formatter(name);
    return true;
  } catch {
    return false;
  }
}

/** The zone of the machine (or browser) running this code. */
export const systemZone = (): Zone => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/** `name` when it is a zone, else `fallback` when that is one, else the system zone: a bad value never throws. */
export function resolveZone(name?: string | null, fallback?: string | null): Zone {
  if (isZone(name)) return name;
  if (isZone(fallback)) return fallback;
  return systemZone();
}

export type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

/** The wall clock of an instant in a zone. */
export function zonedParts(zone: Zone, at: Date | number | string): ZonedParts {
  const out: Record<string, number> = {};
  for (const p of formatter(zone).formatToParts(new Date(at))) if (p.type !== "literal") out[p.type] = Number(p.value);
  return {
    year: out.year!,
    month: out.month!,
    day: out.day!,
    hour: out.hour!,
    minute: out.minute!,
    second: out.second!,
  };
}

/** The zone's offset from UTC at an instant, in milliseconds (positive east of Greenwich). */
function offsetAt(zone: Zone, ms: number): number {
  const p = zonedParts(zone, ms);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

/**
 * The instant at which a zone's wall clock shows the given date and time. A time that doesn't exist (the hour skipped
 * when clocks go forward) moves forward to the first one that does; an ambiguous time (the hour repeated when clocks go
 * back) is the earlier of the two.
 */
export function zonedInstant(
  zone: Zone,
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
): Date {
  const wall = Date.UTC(year, month - 1, day, hour, minute, second);
  const before = offsetAt(zone, wall - 86_400_000);
  const after = offsetAt(zone, wall + 86_400_000);
  const valid = [...new Set([before, after])]
    .map((offset) => wall - offset)
    .filter((ms) => {
      const p = zonedParts(zone, ms);
      return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) === wall;
    })
    .sort((a, b) => a - b);
  // No match: the wall time falls in a gap. The offset from before the gap lands just after it.
  return new Date(valid[0] ?? wall - before);
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** A calendar day as `YYYY-MM-DD`. */
export type DayKey = string;

const keyOf = (y: number, m: number, d: number): DayKey => `${String(y).padStart(4, "0")}-${pad2(m)}-${pad2(d)}`;
const splitKey = (key: DayKey): [number, number, number] => {
  const [y, m, d] = key.split("-").map(Number);
  return [y!, m!, d!];
};

/** The day an instant falls on in a zone. */
export function dayKey(zone: Zone, at: Date | number | string): DayKey {
  const p = zonedParts(zone, at);
  return keyOf(p.year, p.month, p.day);
}

/** Calendar arithmetic on day keys (zone-free, so a DST day is still one day). */
export function addDays(key: DayKey, n: number): DayKey {
  const [y, m, d] = splitKey(key);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return keyOf(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** First day of the month containing the day, moved by `n` months. */
export function addMonths(key: DayKey, n: number): DayKey {
  const [y, m] = splitKey(key);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  return keyOf(t.getUTCFullYear(), t.getUTCMonth() + 1, 1);
}

export const startOfMonth = (key: DayKey): DayKey => addMonths(key, 0);

/** 0 = Monday … 6 = Sunday. */
export function weekdayIndex(key: DayKey): number {
  const [y, m, d] = splitKey(key);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

/** The Monday of the week containing the day. */
export const startOfWeek = (key: DayKey): DayKey => addDays(key, -weekdayIndex(key));

/** `YYYY-MM` of a day. */
export const monthKey = (key: DayKey): string => key.slice(0, 7);

/** Whether `key` is a real calendar day (`2026-02-30` is not). */
export function isDayKey(key: string): boolean {
  const m = key.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  return addDays(key, 0) === key;
}

/** The instant a day starts at in a zone (midnight, or the first valid minute after it). */
export function dayStart(zone: Zone, key: DayKey): Date {
  const [y, m, d] = splitKey(key);
  return zonedInstant(zone, y, m, d);
}

/** The instant a day starts at in a zone, from any instant on that day. */
export const dayStartAt = (zone: Zone, at: Date | number | string): Date => dayStart(zone, dayKey(zone, at));

/** `HH:mm` of an instant on a zone's clock. */
export function formatClock(zone: Zone, at: Date | number | string): string {
  const p = zonedParts(zone, at);
  return `${pad2(p.hour)}:${pad2(p.minute)}`;
}

/** An instant as a `datetime-local` value (`YYYY-MM-DDTHH:mm`) on a zone's clock, seconds dropped. */
export function toZonedInput(zone: Zone, at: Date | number | string): string {
  const p = zonedParts(zone, at);
  return `${keyOf(p.year, p.month, p.day)}T${pad2(p.hour)}:${pad2(p.minute)}`;
}

/** A `datetime-local` value read on a zone's clock; undefined when it isn't one. */
export function parseZonedInput(zone: Zone, input: string): Date | undefined {
  const m = input.trim().match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return undefined;
  const [y, mo, d, h, mi, s] = [m[1], m[2], m[3], m[4], m[5], m[6] ?? "0"].map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  if (!isDayKey(keyOf(y, mo, d)) || h > 23 || mi > 59 || s > 59) return undefined;
  return zonedInstant(zone, y, mo, d, h, mi, s);
}

/** A date for people ("5 Mar 2026"), the day an instant falls on in a zone. `locale` is an Intl tag (default en-GB). */
export function formatDay(
  zone: Zone,
  at: Date | number | string,
  options: Intl.DateTimeFormatOptions = {},
  locale = "en-GB",
): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: zone,
    day: "numeric",
    month: "short",
    year: "numeric",
    ...options,
  }).format(new Date(at));
}

// --- Properties: free key/value pairs on a client or project (ticket numbers, links, ...) ---

export type Property = { key: string; value: string };

/** Longest notes text (Markdown) on a client or project. */
export const MAX_NOTES_LENGTH = 10_000;

/** Notes as stored: trimmed, and `null` when there is nothing in them. */
export const cleanNotes = (text: string | null | undefined): string | null => text?.trim() || null;

export const MAX_PROPERTIES = 30;
export const MAX_PROPERTY_KEY = 50;
export const MAX_PROPERTY_VALUE = 500;

/** Trims every pair and drops the ones with neither key nor value (an empty form row). Keeps the order. */
export const cleanProperties = (list: readonly Property[] | null | undefined): Property[] =>
  (list ?? []).map((p) => ({ key: p.key.trim(), value: p.value.trim() })).filter((p) => p.key !== "" || p.value !== "");

/** Why a (cleaned) list can't be stored, or undefined: a key is needed, keys are unique ignoring case, lengths are capped. */
export function propertiesError(list: readonly Property[]): string | undefined {
  if (list.length > MAX_PROPERTIES) return `Use at most ${MAX_PROPERTIES} properties.`;
  const seen = new Set<string>();
  for (const { key, value } of list) {
    if (!key) return `A property needs a name (its value is '${value}').`;
    if (key.length > MAX_PROPERTY_KEY) return `Keep a property name under ${MAX_PROPERTY_KEY} characters ('${key}').`;
    if (value.length > MAX_PROPERTY_VALUE) return `Keep the value of '${key}' under ${MAX_PROPERTY_VALUE} characters.`;
    const lower = key.toLowerCase();
    if (seen.has(lower)) return `There are two properties called '${key}'.`;
    seen.add(lower);
  }
  return undefined;
}

/** "ticket=https://x/y?a=b" → { key: "ticket", value: "https://x/y?a=b" } (splits at the first `=`); undefined without one. */
export function parseProperty(text: string): Property | undefined {
  const at = text.indexOf("=");
  if (at < 0) return undefined;
  return { key: text.slice(0, at).trim(), value: text.slice(at + 1).trim() };
}

/** The link a value stands for, or null. Only http(s) and mailto: a stored `javascript:` value must never become a link. */
export function propertyHref(value: string): string | null {
  const v = value.trim();
  return /^(https?:\/\/\S+|mailto:\S+)$/i.test(v) ? v : null;
}
