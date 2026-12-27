export const PAGE_SIZE = 50;

export type Page<T> = { rows: T[]; total: number; page: number; pageCount: number };

/** One page of `items` (1-based). A page past the end is clamped to the last page. */
export function paginate<T>(items: T[], page: number, pageSize = PAGE_SIZE): Page<T> {
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(Math.max(1, page), pageCount);
  return {
    rows: items.slice((current - 1) * pageSize, current * pageSize),
    total: items.length,
    page: current,
    pageCount,
  };
}

/**
 * Like `paginate`, but a page only ends at a day boundary: a day is never split across pages. `items` must already be
 * ordered so that a day's items are adjacent; `dayOf` names the day of an item. A page holds whole days up to about
 * `pageSize` items; a single day larger than that gets a page to itself.
 */
export function paginateDays<T>(items: T[], page: number, dayOf: (item: T) => string, pageSize = PAGE_SIZE): Page<T> {
  const pages: T[][] = [[]];
  let i = 0;
  while (i < items.length) {
    const day = dayOf(items[i]);
    let j = i;
    while (j < items.length && dayOf(items[j]) === day) j++;
    const run = items.slice(i, j);
    const last = pages[pages.length - 1];
    if (last.length > 0 && last.length + run.length > pageSize) pages.push(run);
    else last.push(...run);
    i = j;
  }
  const pageCount = pages.length;
  const current = Math.min(Math.max(1, page), pageCount);
  return { rows: pages[current - 1], total: items.length, page: current, pageCount };
}
