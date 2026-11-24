import { describe, expect, test } from "bun:test";
import { paginate } from "../lib/paginate";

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
