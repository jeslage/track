import { expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// Dates and times go through DatePicker/DateTimePicker/MonthPicker (shadcn Calendar), never a native browser input.
const root = join(import.meta.dir, "..", "src");
const native = /type=["'{]+\s*["']?(date|time|datetime-local|month|week)["']/;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (["node_modules", ".next", "test"].includes(name)) return [];
    if (statSync(path).isDirectory()) return sources(path);
    return name.endsWith(".tsx") ? [path] : [];
  });
}

test("no native date or time inputs", () => {
  const offenders = sources(root)
    .filter((p) => native.test(readFileSync(p, "utf8")))
    .map((p) => relative(root, p));
  expect(offenders).toEqual([]);
});
