import { describe, expect, test } from "bun:test";
import { paginate, paginateDays } from "../lib/paginate";

const items = Array.from({ length: 7 }, (_, i) => i + 1);

describe("paginate", () => {
  test("slices pages", () => {
    expect(paginate(items, 1, 3)).toEqual({ rows: [1, 2, 3], total: 7, page: 1, pageCount: 3 });
    expect(paginate(items, 3, 3).rows).toEqual([7]);
  });
  test("clamps a page past the end and below 1", () => {
    expect(paginate(items, 99, 3).page).toBe(3);
    expect(paginate(items, 0, 3).page).toBe(1);
  });
  test("empty list has one empty page", () => {
    expect(paginate([], 1)).toEqual({ rows: [], total: 0, page: 1, pageCount: 1 });
  });
});

describe("paginateDays", () => {
  const day = (n: number) => `d${Math.floor(n / 10)}`;
  // days d0 (4 items), d1 (3 items), d2 (5 items)
  const days = [0, 1, 2, 3, 10, 11, 12, 20, 21, 22, 23, 24];
  test("never splits a day", () => {
    const p1 = paginateDays(days, 1, day, 6);
    expect(p1.rows).toEqual([0, 1, 2, 3]);
    expect(p1.pageCount).toBe(3);
    expect(paginateDays(days, 2, day, 6).rows).toEqual([10, 11, 12]);
    expect(paginateDays(days, 3, day, 6).rows).toEqual([20, 21, 22, 23, 24]);
  });
  test("packs whole days up to the page size", () => {
    expect(paginateDays(days, 1, day, 8).rows).toEqual([0, 1, 2, 3, 10, 11, 12]);
  });
  test("a day larger than the page size gets its own page", () => {
    expect(paginateDays(days, 1, day, 2).rows).toEqual([0, 1, 2, 3]);
  });
  test("clamps the page; empty list has one empty page", () => {
    expect(paginateDays(days, 99, day, 6).page).toBe(3);
    expect(paginateDays([], 1, day)).toEqual({ rows: [], total: 0, page: 1, pageCount: 1 });
  });
});
