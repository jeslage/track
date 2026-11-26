import { expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// Code bundled into the browser must not import `@track/core` or `@track/db` (they pull in drizzle and bun:sqlite,
// and core's formatting stays out of client bundles). Shared rules come from `@track/core/pure` instead.
const root = join(import.meta.dir, "..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "node_modules" || name === ".next") return [];
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

// Pure modules that client code imports without carrying a "use client" directive themselves.
const sharedWithClient = ["lib/schemas.ts", "lib/hours.ts", "lib/local-time.ts", "lib/sort.ts", "lib/paginate.ts"];

const isClient = (path: string, text: string) =>
  /^\s*["']use client["']/.test(text) || sharedWithClient.includes(relative(root, path));

// A value import of the root packages (type-only imports are erased and fine).
const forbidden = /^import\s+(?!type\b)[^;]*?from\s+["']@track\/(core|db)(\/bun)?["']/m;

test("client-bundled files never import @track/core or @track/db (use @track/core/pure)", () => {
  const offenders = sources(root)
    .filter((path) => !path.includes("/test/"))
    .filter((path) => {
      const text = readFileSync(path, "utf8");
      return isClient(path, text) && forbidden.test(text);
    })
    .map((path) => relative(root, path));
  expect(offenders).toEqual([]);
});

test("the guard sees the files it is meant to watch", () => {
  const watched = sources(root).filter((p) => isClient(p, readFileSync(p, "utf8")));
  expect(watched.length).toBeGreaterThan(10);
  expect(watched.map((p) => relative(root, p))).toContain("lib/schemas.ts");
});
