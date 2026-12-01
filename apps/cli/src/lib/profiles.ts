import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { TrackError } from "@track/core";
import { profilesPath } from "@track/db";

/**
 * A profile is a name for one database file plus one server-login file, so a person can keep separate sets of
 * data (a company that syncs to a team server, a private business) that never see each other. `default` is
 * implicit: the usual database and login, so nobody who doesn't use profiles notices anything.
 */
export type Profile = { db: string; config: string };
export type Registry = { current: string | null; profiles: Record<string, Profile> };

export const DEFAULT_PROFILE = "default";
const NAME = /^[a-z0-9][a-z0-9-]{0,31}$/;

export const validName = (name: string) => NAME.test(name) && name !== DEFAULT_PROFILE;

/** The stored registry; empty when there is none yet. A damaged file is an error, never silently ignored. */
export function readRegistry(path = profilesPath()): Registry {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return { current: null, profiles: {} };
  }
  const damaged = new TrackError(`${path} is damaged. Fix or delete it.`);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw damaged;
  }
  if (typeof data !== "object" || data === null) throw damaged;
  const { current, profiles } = data as { current?: unknown; profiles?: unknown };
  if (typeof profiles !== "object" || profiles === null) throw damaged;
  if (current !== null && current !== undefined && typeof current !== "string") throw damaged;
  const out: Registry = { current: (current as string | null | undefined) ?? null, profiles: {} };
  for (const [name, p] of Object.entries(profiles)) {
    const { db, config } = (p ?? {}) as Partial<Profile>;
    if (!validName(name) || typeof db !== "string" || typeof config !== "string") throw damaged;
    out.profiles[name] = { db, config };
  }
  if (out.current !== null && out.current !== DEFAULT_PROFILE && !out.profiles[out.current]) out.current = null;
  return out;
}

export function writeRegistry(registry: Registry, path = profilesPath()) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(path, `${JSON.stringify(registry, null, 2)}\n`, { mode: 0o600 });
  chmodSync(path, 0o600);
}

/**
 * Takes `--profile <name>` / `--profile=<name>` out of the command line (anywhere before `--`), so the rest of
 * the CLI never sees it as a stray word. Returns what is left and the name, if one was given.
 */
export function stripProfileFlag(argv: string[]): { argv: string[]; name?: string } {
  const rest: string[] = [];
  let name: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] as string;
    if (a === "--") {
      rest.push(...argv.slice(i));
      break;
    }
    if (a === "--profile") {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("-")) throw new TrackError("--profile needs a name.");
      name = value;
      i++;
    } else if (a.startsWith("--profile=")) {
      name = a.slice("--profile=".length);
      if (!name) throw new TrackError("--profile needs a name.");
    } else rest.push(a);
  }
  return { argv: rest, name };
}

/** `db`/`config` are null for `default`: the usual paths, with no override. */
export type Resolved = { name: string; db: string | null; config: string | null };

/**
 * Which profile applies, first match wins: `--profile`, `$TRACK_PROFILE`, then, when `$TRACK_DB` or `$TRACK_CONFIG`
 * is set (scripts, tests, the dashboard), none at all, then the registry's `current`, else `default` (null).
 */
export function resolveProfile(input: {
  flag?: string;
  env: Record<string, string | undefined>;
  registry: Registry;
}): Resolved | null {
  const { registry, env } = input;
  const named = input.flag ?? (env.TRACK_PROFILE || undefined);
  const name = named ?? (env.TRACK_DB || env.TRACK_CONFIG ? undefined : (registry.current ?? undefined));
  if (name === undefined) return null;
  if (name === DEFAULT_PROFILE) return { name, db: null, config: null };
  const profile = registry.profiles[name];
  if (!profile) {
    const known = Object.keys(registry.profiles);
    throw new TrackError(
      `There is no profile '${name}'. ${known.length ? `Known: ${known.join(", ")}.` : "Add one with `track profile add <name>`."}`,
    );
  }
  return { name, db: profile.db, config: profile.config };
}

/** Makes the resolved profile the one this process (and the background sync it starts) uses. */
export function applyProfile(resolved: Resolved | null, env: Record<string, string | undefined> = process.env) {
  if (!resolved) return;
  env.TRACK_PROFILE = resolved.name;
  for (const [key, value] of [
    ["TRACK_DB", resolved.db],
    ["TRACK_CONFIG", resolved.config],
  ] as const) {
    if (value === null) delete env[key];
    else env[key] = value;
  }
}

/** The active profile's name, or null for `default` / none. */
export const activeProfile = (env: Record<string, string | undefined> = process.env): string | null =>
  env.TRACK_PROFILE && env.TRACK_PROFILE !== DEFAULT_PROFILE ? env.TRACK_PROFILE : null;
