import { expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// The SPA runs in a browser (and in Electron's sandboxed page): it may import `@track/core/pure` and the shared package,
// but never core, db, auth or the server. The api package only as a type (`import type`), for TrackApi.
const src = join(import.meta.dirname, "../src");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
  });

const imports = files(src).flatMap((file) =>
  [...readFileSync(file, "utf8").matchAll(/^import\s+(type\s+)?[^;]*?from\s+["']([^"']+)["']/gm)].map((m) => ({
    file,
    type: Boolean(m[1]),
    spec: m[2] as string,
  })),
);

test("no server-side package is imported as a value", () => {
  const bad = imports.filter(
    ({ spec, type }) =>
      /^@track\/(core|db|auth|server|mail|sync|api)(\/|$)/.test(spec) && spec !== "@track/core/pure" && !type,
  );
  expect(bad).toEqual([]);
});

test("the guard sees imports", () => {
  expect(imports.length).toBeGreaterThan(20);
});
