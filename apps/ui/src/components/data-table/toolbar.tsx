import type { ReactNode } from "react";

/** One row above a table: `start` (headline, filters, period) on the left, `end` (buttons, Columns menu) on the right. */
export function TableToolbar({ start, end }: { start?: ReactNode; end?: ReactNode }) {
  if (!start && !end) return null;
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <div className="flex min-w-0 flex-wrap items-end gap-4">{start}</div>
      <div className="ml-auto flex items-center gap-2">{end}</div>
    </div>
  );
}
