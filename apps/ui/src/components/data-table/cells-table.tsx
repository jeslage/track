import type { ColumnDef } from "@tanstack/react-table";
import type { Sort } from "@track/shared/sort";
import { type ReactNode, useMemo } from "react";
import { DataTable } from "@/components/data-table/data-table";

export type ColumnSpec = {
  id: string;
  label: string;
  /** Header becomes a sort button; the page must sort by this id. */
  sortable?: boolean;
  /** Offer the column in the Columns menu (default true). */
  hideable?: boolean;
  /** Header and cell classes, e.g. `w-px`, `text-right`. */
  className?: string;
  /** Icon before the header label, e.g. `<ClockIcon />`. */
  icon?: ReactNode;
  /** No header text (action columns). */
  hideHeader?: boolean;
};

/** A row whose cells the server already rendered: React nodes cross the server→client boundary, functions don't. */
export type CellRow = { id: string; className?: string; cells: Record<string, ReactNode> };

/**
 * `DataTable` for server pages: the page sorts, formats and renders the cells (so core's formatting and server-only
 * helpers stay out of client bundles) and passes plain column specs; this wrapper turns them into TanStack columns.
 */
export function CellsTable({
  tableId,
  columns,
  rows,
  sort,
  defaultSort,
  footerCells,
  toolbarStart,
  toolbarEnd,
}: {
  tableId: string;
  columns: ColumnSpec[];
  rows: CellRow[];
  sort: Sort;
  defaultSort: Sort;
  footerCells?: Record<string, ReactNode>;
  toolbarStart?: ReactNode;
  toolbarEnd?: ReactNode;
}) {
  const defs = useMemo<ColumnDef<CellRow>[]>(
    () =>
      columns.map((c) => ({
        id: c.id,
        meta: { label: c.label, className: c.className, icon: c.icon, hideHeader: c.hideHeader },
        enableSorting: !!c.sortable,
        enableHiding: c.hideable !== false,
        cell: ({ row }) => row.original.cells[c.id],
      })),
    [columns],
  );
  return (
    <DataTable
      tableId={tableId}
      columns={defs}
      data={rows}
      getRowId={(r) => r.id}
      rowClassName={(r) => r.className}
      sort={sort}
      defaultSort={defaultSort}
      footerCells={footerCells}
      toolbarStart={toolbarStart}
      toolbarEnd={toolbarEnd}
    />
  );
}
