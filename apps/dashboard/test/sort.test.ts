import { describe, expect, test } from "bun:test";
import { nextSort, parseSort, sortRows } from "../lib/sort";

const fallback = { id: "date", dir: "desc" } as const;

describe("parseSort", () => {
  test("accepts an allowed id and direction", () => {
    expect(parseSort({ sort: "project", dir: "desc" }, ["project", "date"], fallback)).toEqual({
      id: "project",
      dir: "desc",
    });
  });
  test("unknown or missing id falls back", () => {
    expect(parseSort({ sort: "nope" }, ["date"], fallback)).toEqual(fallback);
    expect(parseSort({}, ["date"], fallback)).toEqual(fallback);
  });
  test("bad dir: ascending, or the default's direction for the default column", () => {
    expect(parseSort({ sort: "project", dir: "x" }, ["project", "date"], fallback).dir).toBe("asc");
    expect(parseSort({ sort: "date", dir: "x" }, ["date"], fallback).dir).toBe("desc");
  });
});

describe("nextSort", () => {
  test("cycles asc, desc, default", () => {
    const a = nextSort(fallback, "project", fallback);
    expect(a).toEqual({ id: "project", dir: "asc" });
    const b = nextSort(a, "project", fallback);
    expect(b).toEqual({ id: "project", dir: "desc" });
    expect(nextSort(b, "project", fallback)).toEqual(fallback);
  });
});

describe("sortRows", () => {
  const rows = [
    { n: "b", v: 2 },
    { n: "a", v: null },
    { n: "c", v: 1 },
    { n: "B2", v: 2 },
  ];
  const acc = { n: (r: (typeof rows)[number]) => r.n, v: (r: (typeof rows)[number]) => r.v };
  test("strings, case-insensitive and numeric-aware", () => {
    expect(sortRows(rows, acc, { id: "n", dir: "asc" }).map((r) => r.n)).toEqual(["a", "b", "B2", "c"]);
  });
  test("nulls last in both directions, stable ties", () => {
    expect(sortRows(rows, acc, { id: "v", dir: "asc" }).map((r) => r.n)).toEqual(["c", "b", "B2", "a"]);
    expect(sortRows(rows, acc, { id: "v", dir: "desc" }).map((r) => r.n)).toEqual(["b", "B2", "c", "a"]);
  });
  test("unknown column keeps order and doesn't mutate", () => {
    expect(sortRows(rows, acc, { id: "zzz", dir: "asc" })).toEqual(rows);
  });
});
