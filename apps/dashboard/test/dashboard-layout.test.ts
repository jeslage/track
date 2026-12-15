import { describe, expect, test } from "bun:test";
import {
  addRow,
  addWidget,
  defaultLayout,
  firstFreeSlot,
  type Layout,
  moveRow,
  moveWidget,
  normalizeLayout,
  parseLayout,
  placedWidgets,
  removeRow,
  removeWidget,
} from "../lib/dashboard-layout";
import { dashboardLayoutInput } from "../lib/schemas";

const three = (): Layout => ({
  v: 1,
  rows: [
    { id: "a", kind: "three", slots: ["byClient", null, null] },
    { id: "b", kind: "two", slots: ["perDay", "stats"] },
    { id: "c", kind: "full", slots: [null] },
  ],
});

describe("default and normalize", () => {
  test("the default is the original page, the other widgets start unplaced, and it passes its own schema", () => {
    const d = defaultLayout();
    expect(placedWidgets(d)).toEqual(["timer", "stats", "perDay", "byClient", "byProject"]);
    expect(dashboardLayoutInput.safeParse(d).success).toBe(true);
    expect(normalizeLayout(d)).toEqual(d);
  });
  test("garbage and missing storage give the default", () => {
    for (const bad of [null, undefined, "", "{", "[]", '{"rows":5}', '"x"'])
      expect(parseLayout(bad)).toEqual(defaultLayout());
  });
  test("drops unknown widgets, keeps repeats and fixes slot counts", () => {
    const l = normalizeLayout({
      v: 1,
      rows: [
        { id: "a", kind: "three", slots: ["perDay", "byClient", "byClient", "stats"] },
        { id: "a", kind: "full", slots: ["timer"] },
        { id: "b", kind: "two", slots: ["nope", "timer"] },
        { id: "c", kind: "weird", slots: [] },
        { id: "d", kind: "two", slots: ["byClient"] },
      ],
    });
    expect(l.rows.map((r) => r.id)).toEqual(["a", "b", "d"]);
    expect(l.rows[0].slots).toEqual(["perDay", "byClient", "byClient"]);
    expect(l.rows[1].slots).toEqual([null, "timer"]);
    expect(l.rows[2].slots).toEqual(["byClient", null]);
  });
  test("caps the number of rows", () => {
    const rows = Array.from({ length: 50 }, (_, i) => ({ id: `r${i}`, kind: "full", slots: [null] }));
    expect(normalizeLayout({ v: 1, rows }).rows).toHaveLength(20);
  });
});

describe("moving", () => {
  test("moves into an empty slot and swaps with an occupied one", () => {
    const moved = moveWidget(three(), { row: 0, slot: 0 }, { row: 0, slot: 2 });
    expect(moved.rows[0].slots).toEqual([null, null, "byClient"]);
    const swapped = moveWidget(three(), { row: 1, slot: 0 }, { row: 1, slot: 1 });
    expect(swapped.rows[1].slots).toEqual(["stats", "perDay"]);
  });
  test("any widget can go to any row, whatever its width", () => {
    const l = three();
    const wide = moveWidget(l, { row: 1, slot: 0 }, { row: 0, slot: 1 }); // perDay into three columns
    expect(wide.rows[0].slots).toEqual(["byClient", "perDay", null]);
    const swapped = moveWidget(l, { row: 0, slot: 0 }, { row: 1, slot: 0 }); // across rows of different widths
    expect(swapped.rows[0].slots[0]).toBe("perDay");
    expect(swapped.rows[1].slots[0]).toBe("byClient");
    expect(moveWidget(l, { row: 1, slot: 0 }, { row: 2, slot: 0 }).rows[2].slots).toEqual(["perDay"]);
  });
  test("bad addresses and empty sources do nothing", () => {
    const l = three();
    expect(moveWidget(l, { row: 9, slot: 0 }, { row: 0, slot: 0 })).toBe(l);
    expect(moveWidget(l, { row: 0, slot: 1 }, { row: 0, slot: 2 })).toBe(l);
    expect(moveWidget(l, { row: 0, slot: 0 }, { row: 0, slot: 0 })).toBe(l);
    expect(moveWidget(l, { row: 0, slot: 0 }, { row: 0, slot: 7 })).toBe(l);
  });
  test("does not change the layout it was given", () => {
    const l = three();
    moveWidget(l, { row: 0, slot: 0 }, { row: 0, slot: 2 });
    expect(l).toEqual(three());
  });
});

describe("adding and removing widgets", () => {
  test("empties one slot and finds the first free one", () => {
    const l = removeWidget(three(), { row: 0, slot: 0 });
    expect(l.rows[0].slots[0]).toBeNull();
    expect(removeWidget(l, { row: 0, slot: 0 })).toBe(l); // already empty
    expect(firstFreeSlot(l)).toEqual({ row: 0, slot: 0 });
  });
  test("adds a widget to an empty slot, also one that is placed already", () => {
    const l = three();
    expect(addWidget(l, "timer", { row: 0, slot: 1 }).rows[0].slots).toEqual(["byClient", "timer", null]);
    expect(addWidget(l, "byClient", { row: 2, slot: 0 }).rows[2].slots).toEqual(["byClient"]); // a second copy
    expect(addWidget(l, "timer", { row: 1, slot: 0 })).toBe(l); // slot taken
    expect(addWidget(l, "timer", { row: 2, slot: 0 }).rows[2].slots).toEqual(["timer"]);
  });
  test("a full page has no free slot", () => {
    expect(firstFreeSlot(defaultLayout())).toBeNull();
  });
});

describe("rows", () => {
  test("adds, removes and reorders", () => {
    const l = addRow(three(), "two", "d", 1);
    expect(l.rows.map((r) => r.id)).toEqual(["a", "d", "b", "c"]);
    expect(addRow(l, "full", "d")).toBe(l); // id taken
    expect(moveRow(l, 3, 0).rows.map((r) => r.id)).toEqual(["c", "a", "d", "b"]);
    const removed = removeRow(l, 2);
    expect(removed.rows.map((r) => r.id)).toEqual(["a", "d", "c"]);
  });
});

describe("schema", () => {
  test("accepts a layout and refuses unknown widgets, row kinds and sizes", () => {
    expect(dashboardLayoutInput.safeParse(three()).success).toBe(true);
    expect(dashboardLayoutInput.safeParse({ v: 1, rows: [{ id: "a", kind: "four", slots: [null] }] }).success).toBe(
      false,
    );
    expect(dashboardLayoutInput.safeParse({ v: 1, rows: [{ id: "a", kind: "full", slots: ["x"] }] }).success).toBe(
      false,
    );
    expect(
      dashboardLayoutInput.safeParse({ v: 1, rows: [{ id: "a", kind: "full", slots: [null, null, null, null] }] })
        .success,
    ).toBe(false);
  });
});
