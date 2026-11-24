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
