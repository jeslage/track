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

/** 5_400_000 → "1h 30m"; zero → "0m"; under a minute → "<1m". */
export function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (ms <= 0) return "0m";
  if (minutes < 1) return "<1m";
  const h = Math.floor(minutes / 60);
  return h ? `${h}h ${String(minutes % 60).padStart(2, "0")}m` : `${minutes}m`;
}

/** Planned time for people: 2400 → "40h", 450 → "7h 30m", 6 → "6m". */
export function formatHours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h && `${h}h`, m && `${m}m`].filter(Boolean).join(" ") || "0m";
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

/** What a user types to confirm deleting a project together with its entries (`removeProject` with `withEntries`). */
export const DELETE_PROJECT_PHRASE = "delete project";

/** Whether `typed` is the confirmation phrase (ignores case and surrounding spaces). */
export const isDeleteProjectPhrase = (typed: string | undefined | null) =>
  (typed ?? "").trim().toLowerCase() === DELETE_PROJECT_PHRASE;

/** Organization-wide roles. What each may do is `permissionsForRole` (core, `roles.ts`). */
export const ROLES = ["owner", "admin", "project_owner", "member"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  project_owner: "Project owner",
  member: "Member",
};

/** The roles an invitation can offer (nobody is invited as owner). */
export const INVITABLE_ROLES = ["admin", "project_owner", "member"] as const;
