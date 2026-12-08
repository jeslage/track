import { expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// A device's bearer token must never act as a browser login (see `cookieOnlyHeaders` in @track/auth): every call into
// Better Auth that takes the request's headers has to take the cookie only. A source scan, because the session helper
// itself needs Next to run.
const root = join(import.meta.dir, "..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "node_modules" || name === ".next" || name === "test") return [];
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

test("the dashboard passes Better Auth the cookie, never the request's own headers", () => {
  const offenders = sources(root).filter((path) =>
    /headers:\s*(await\s+)?headers\(\)/.test(readFileSync(path, "utf8")),
  );
  expect(offenders.map((p) => relative(root, p))).toEqual([]);
});

test("the files that ask Better Auth about the browser's login use cookieOnlyHeaders", () => {
  // (The devices page no longer asks Better Auth: it lists the person from `requireSession`, which does, with `listLogins`.)
  for (const file of ["lib/session.ts", "lib/actions/devices.ts"])
    expect(readFileSync(join(root, file), "utf8"), file).toContain("cookieOnlyHeaders(");
});
