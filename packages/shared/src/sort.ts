export type SortDir = "asc" | "desc";
export type Sort = { id: string; dir: SortDir };

type Sortable = string | number | null | undefined;

/**
 * Read `?sort=&dir=` of a table. An id that isn't in `allowed` (or a missing one) falls back to `fallback`;
 * a bad `dir` falls back to the fallback's direction when ids match, else ascending.
 */
export function parseSort(raw: { sort?: string; dir?: string }, allowed: readonly string[], fallback: Sort): Sort {
  if (!raw.sort || !allowed.includes(raw.sort)) return fallback;
  const dir: SortDir =
    raw.dir === "desc" || raw.dir === "asc" ? raw.dir : raw.sort === fallback.id ? fallback.dir : "asc";
  return { id: raw.sort, dir };
}

/** Click on a column header: new column → ascending, same column ascending → descending, descending → the default. */
export function nextSort(current: Sort, id: string, fallback: Sort): Sort {
  if (current.id !== id) return { id, dir: "asc" };
  if (current.dir === "asc") return { id, dir: "desc" };
  return fallback;
}

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function compare(a: Sortable, b: Sortable): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return collator.compare(String(a), String(b));
}

/**
 * A sorted copy of `rows`. `accessors` maps a column id to its sort value; null/undefined always sort last, in either
 * direction. The sort is stable, so equal rows keep their incoming order.
 */
export function sortRows<T>(rows: readonly T[], accessors: Record<string, (row: T) => Sortable>, sort: Sort): T[] {
  const get = accessors[sort.id];
  if (!get) return [...rows];
  const sign = sort.dir === "asc" ? 1 : -1;
  return rows
    .map((row, i) => ({ row, i, v: get(row) }))
    .sort((x, y) => {
      const xn = x.v == null;
      const yn = y.v == null;
      if (xn || yn) return xn === yn ? x.i - y.i : xn ? 1 : -1;
      return sign * compare(x.v, y.v) || x.i - y.i;
    })
    .map((x) => x.row);
}
