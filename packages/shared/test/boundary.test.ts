import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// This package is bundled into the browser: it may import only `@track/core/pure` (never core, db, auth, server),
// zod, and itself. A test like apps/dashboard/test/client-boundary.test.ts, for the whole package.
const src = join(import.meta.dirname, "../src");
const imports = readdirSync(src).flatMap((f) => {
  const text = readFileSync(join(src, f), "utf8");
  return [...text.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => ({ file: f, spec: m[1] as string }));
});

test("only pure imports", () => {
  const allowed = (spec: string) => spec.startsWith("./") || spec === "zod" || spec === "@track/core/pure";
  expect(imports.filter(({ spec }) => !allowed(spec))).toEqual([]);
});

test("the guard sees imports", () => {
  expect(imports.length).toBeGreaterThan(5);
});
