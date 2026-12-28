// The dashboard's layout: a stack of rows, each with 1, 2 or 3 slots, each slot empty or holding one widget.
// Pure (no imports, no db), so the editor in the browser and the server share it. Every operation returns a new layout
// and leaves the old one alone; one that would break a rule returns the layout it was given.

/** Widgets a person can place. A widget sits in at most one slot. */
export const WIDGET_IDS = [
  "timer",
  "stats",
  "perDay",
  "schedule",
  "byClient",
  "byProject",
  "topProjects",
  "recent",
  "pinned",
  "heatmap",
  "weekdays",
  "budgets",
  "today",
  "latest",
] as const;
export type WidgetId = (typeof WIDGET_IDS)[number];

export const ROW_KINDS = ["full", "two", "three"] as const;
export type RowKind = (typeof ROW_KINDS)[number];

export type Row = { id: string; kind: RowKind; slots: (WidgetId | null)[] };
export type Layout = { v: 1; rows: Row[] };
/** A slot's address: row index and slot index. */
export type SlotRef = { row: number; slot: number };

export const MAX_ROWS = 20;
/** Local mode (no accounts): the one layout of this machine, in the database's `meta` table. */
export const DASHBOARD_META_KEY = "display.dashboard";

export const columnsOf = (kind: RowKind): number => ({ full: 1, two: 2, three: 3 })[kind];

export const isWidgetId = (v: unknown): v is WidgetId =>
  typeof v === "string" && (WIDGET_IDS as readonly string[]).includes(v);
export const isRowKind = (v: unknown): v is RowKind =>
  typeof v === "string" && (ROW_KINDS as readonly string[]).includes(v);

/** The widgets the page had before it could be changed; everything else starts out unplaced. */
export function defaultLayout(): Layout {
  return {
    v: 1,
    rows: [
      { id: "r-timer", kind: "full", slots: ["timer"] },
      { id: "r-stats", kind: "full", slots: ["stats"] },
      { id: "r-charts", kind: "two", slots: ["perDay", "byClient"] },
      { id: "r-projects", kind: "full", slots: ["byProject"] },
    ],
  };
}

const emptySlots = (kind: RowKind): null[] => Array.from({ length: columnsOf(kind) }, () => null);

/**
 * Whatever was stored (or sent), turned into a valid layout: unknown widgets are dropped (a widget may appear any number of times), slot lists get the length of their row, broken rows go. Nothing usable gives the default.
 */
export function normalizeLayout(raw: unknown): Layout {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as { rows?: unknown }).rows)) return defaultLayout();
  const seenRows = new Set<string>();
  const rows: Row[] = [];
  for (const r of (raw as { rows: unknown[] }).rows) {
    if (rows.length >= MAX_ROWS) break;
    if (!r || typeof r !== "object") continue;
    const { id, kind, slots } = r as { id?: unknown; kind?: unknown; slots?: unknown };
    if (typeof id !== "string" || !id || id.length > 40 || seenRows.has(id) || !isRowKind(kind)) continue;
    seenRows.add(id);
    const row: Row = { id, kind, slots: emptySlots(kind) };
    const given = Array.isArray(slots) ? slots : [];
    for (let i = 0; i < row.slots.length; i++) {
      const w = given[i];
      if (isWidgetId(w)) row.slots[i] = w;
    }
    rows.push(row);
  }
  return { v: 1, rows };
}

/** A stored string (JSON), null or garbage → a valid layout. */
export function parseLayout(stored: string | null | undefined): Layout {
  if (!stored) return defaultLayout();
  try {
    return normalizeLayout(JSON.parse(stored));
  } catch {
    return defaultLayout();
  }
}

export const widgetAt = (layout: Layout, ref: SlotRef): WidgetId | null =>
  layout.rows[ref.row]?.slots[ref.slot] ?? null;

/** Widgets in a slot, top to bottom, left to right. */
export const placedWidgets = (layout: Layout): WidgetId[] =>
  layout.rows.flatMap((r) => r.slots.filter((s): s is WidgetId => s !== null));

const validRef = (layout: Layout, ref: SlotRef) => {
  const row = layout.rows[ref.row];
  return !!row && Number.isInteger(ref.slot) && ref.slot >= 0 && ref.slot < row.slots.length;
};

const withSlots = (layout: Layout, changes: [SlotRef, WidgetId | null][]): Layout => ({
  ...layout,
  rows: layout.rows.map((r, ri) => {
    const mine = changes.filter(([ref]) => ref.row === ri);
    if (!mine.length) return r;
    const slots = [...r.slots];
    for (const [ref, w] of mine) slots[ref.slot] = w;
    return { ...r, slots };
  }),
});

/** Whether the widget in `from` may go to `to` (an empty slot, or one whose widget swaps places with it). */
export function canMove(layout: Layout, from: SlotRef, to: SlotRef): boolean {
  if (!validRef(layout, from) || !validRef(layout, to)) return false;
  if (from.row === to.row && from.slot === to.slot) return false;
  return widgetAt(layout, from) !== null;
}

/** Move a widget to a slot; an occupied target swaps. */
export function moveWidget(layout: Layout, from: SlotRef, to: SlotRef): Layout {
  if (!canMove(layout, from, to)) return layout;
  return withSlots(layout, [
    [to, widgetAt(layout, from)],
    [from, widgetAt(layout, to)],
  ]);
}

/** Put a widget into an empty slot (it may already be placed elsewhere). */
export function addWidget(layout: Layout, widget: WidgetId, to: SlotRef): Layout {
  if (!validRef(layout, to) || widgetAt(layout, to)) return layout;
  if (!isWidgetId(widget)) return layout;
  return withSlots(layout, [[to, widget]]);
}

/** The first empty slot, top to bottom. */
export function firstFreeSlot(layout: Layout): SlotRef | null {
  for (let row = 0; row < layout.rows.length; row++) {
    const slot = layout.rows[row].slots.indexOf(null);
    if (slot >= 0) return { row, slot };
  }
  return null;
}

/** Empty one slot. */
export function removeWidget(layout: Layout, at: SlotRef): Layout {
  if (!validRef(layout, at) || !widgetAt(layout, at)) return layout;
  return withSlots(layout, [[at, null]]);
}

/** A new empty row at the end (or at `at`). `id` must be unused. */
export function addRow(layout: Layout, kind: RowKind, id: string, at = layout.rows.length): Layout {
  if (layout.rows.length >= MAX_ROWS || !id || layout.rows.some((r) => r.id === id)) return layout;
  const rows = [...layout.rows];
  rows.splice(Math.max(0, Math.min(at, rows.length)), 0, { id, kind, slots: emptySlots(kind) });
  return { ...layout, rows };
}

/** Delete a row; its widgets are no longer placed. */
export function removeRow(layout: Layout, rowIndex: number): Layout {
  if (!layout.rows[rowIndex]) return layout;
  return { ...layout, rows: layout.rows.filter((_, i) => i !== rowIndex) };
}

export function moveRow(layout: Layout, from: number, to: number): Layout {
  if (!layout.rows[from] || !layout.rows[to] || from === to) return layout;
  const rows = [...layout.rows];
  const [row] = rows.splice(from, 1);
  rows.splice(to, 0, row);
  return { ...layout, rows };
}

export const sameLayout = (a: Layout, b: Layout): boolean => JSON.stringify(a) === JSON.stringify(b);
