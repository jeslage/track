import { describe, expect, test } from "bun:test";
import { MAX_PINNED, parsePinned, togglePin } from "../lib/pinned";

describe("parsePinned", () => {
  test("garbage and nothing give an empty list", () => {
    expect(parsePinned(null)).toEqual([]);
    expect(parsePinned("not json")).toEqual([]);
    expect(parsePinned('{"a":1}')).toEqual([]);
    expect(parsePinned(42)).toEqual([]);
  });

  test("keeps strings in order, drops repeats, empties and non-strings", () => {
    expect(parsePinned(JSON.stringify(["a", "b", "a", "", 3, null, "c"]))).toEqual(["a", "b", "c"]);
  });

  test("caps the list", () => {
    const many = Array.from({ length: MAX_PINNED + 5 }, (_, i) => `p${i}`);
    expect(parsePinned(many)).toHaveLength(MAX_PINNED);
  });
});

describe("togglePin", () => {
  test("pins at the end and unpins", () => {
    expect(togglePin(["a"], "b")).toEqual(["a", "b"]);
    expect(togglePin(["a", "b"], "a")).toEqual(["b"]);
  });

  test("leaves the given list alone", () => {
    const list = ["a"];
    togglePin(list, "b");
    expect(list).toEqual(["a"]);
  });

  test("refuses a pin past the limit but still unpins", () => {
    const full = Array.from({ length: MAX_PINNED }, (_, i) => `p${i}`);
    expect(togglePin(full, "new")).toEqual(full);
    expect(togglePin(full, "p0")).toHaveLength(MAX_PINNED - 1);
  });
});
