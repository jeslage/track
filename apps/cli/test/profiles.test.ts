import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  applyProfile,
  readRegistry,
  resolveProfile,
  stripProfileFlag,
  validName,
  writeRegistry,
} from "../src/lib/profiles";

const dir = mkdtempSync(join(tmpdir(), "track-profiles-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const registry = {
  current: "work",
  profiles: {
    work: { db: "/w/track.db", config: "/w/server.json" },
    private: { db: "/p/track.db", config: "/p/server.json" },
  },
};

test("names: lowercase, digits and dashes; `default` is reserved", () => {
  for (const ok of ["work", "my-co", "a1"]) expect(validName(ok)).toBe(true);
  for (const bad of ["", "Work", "-x", "a_b", "a/b", "default", "x".repeat(33)]) expect(validName(bad)).toBe(false);
});

test("--profile is taken out of the arguments, wherever it stands", () => {
  expect(stripProfileFlag(["start", "--profile", "work", "-p", "X"])).toEqual({
    argv: ["start", "-p", "X"],
    name: "work",
  });
  expect(stripProfileFlag(["--profile=private", "status"])).toEqual({ argv: ["status"], name: "private" });
  expect(stripProfileFlag(["log"])).toEqual({ argv: ["log"], name: undefined });
  expect(stripProfileFlag(["start", "--", "--profile", "x"]).name).toBeUndefined(); // after `--` it's an argument
  expect(() => stripProfileFlag(["--profile"])).toThrow("needs a name");
  expect(() => stripProfileFlag(["--profile", "--json"])).toThrow("needs a name");
});

test("which profile applies: flag, then $TRACK_PROFILE, then explicit paths, then current", () => {
  const r = (flag: string | undefined, env: Record<string, string>) => resolveProfile({ flag, env, registry });
  expect(r(undefined, {})?.name).toBe("work"); // current
  expect(r("private", { TRACK_PROFILE: "work" })?.name).toBe("private"); // flag beats env
  expect(r(undefined, { TRACK_PROFILE: "private" })?.name).toBe("private");
  expect(r(undefined, { TRACK_DB: "/x.db" })).toBeNull(); // explicit paths: no profile at all
  expect(r("private", { TRACK_DB: "/x.db" })?.db).toBe("/p/track.db"); // but a flag still wins
  expect(r("default", {})).toEqual({ name: "default", db: null, config: null });
  expect(resolveProfile({ env: {}, registry: { current: null, profiles: {} } })).toBeNull();
  expect(() => r("nope", {})).toThrow("no profile 'nope'");
});

test("applying sets the paths, and `default` clears them so a child process doesn't fall back to `current`", () => {
  const env: Record<string, string | undefined> = {};
  applyProfile(resolveProfile({ flag: "work", env, registry }), env);
  expect(env).toEqual({ TRACK_PROFILE: "work", TRACK_DB: "/w/track.db", TRACK_CONFIG: "/w/server.json" });
  applyProfile(resolveProfile({ flag: "default", env, registry }), env);
  expect(env).toEqual({ TRACK_PROFILE: "default" });
});

test("the registry is stored private, and a damaged one is an error", () => {
  const path = join(dir, "sub", "profiles.json");
  expect(readRegistry(path)).toEqual({ current: null, profiles: {} });
  writeRegistry(registry, path);
  expect(readRegistry(path)).toEqual(registry);
  expect(statSync(path).mode & 0o777).toBe(0o600);
  writeFileSync(path, "{not json");
  expect(() => readRegistry(path)).toThrow("damaged");
  writeFileSync(path, JSON.stringify({ current: null, profiles: { Bad: { db: "a", config: "b" } } }));
  expect(() => readRegistry(path)).toThrow("damaged");
  writeFileSync(path, JSON.stringify({ current: "gone", profiles: {} })); // a current that no longer exists is dropped
  expect(readRegistry(path).current).toBeNull();
});
