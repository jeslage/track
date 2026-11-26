"use client";

import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  type RowData,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import type { ReactNode } from "react";
import { HeaderLabel, SortHeader } from "@/components/data-table/sort-header";
import { TableToolbar } from "@/components/data-table/toolbar";
import { useColumnVisibility } from "@/components/data-table/use-column-visibility";
import { ViewOptions } from "@/components/data-table/view-options";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Sort } from "@/lib/sort";
import { cn } from "@/lib/utils";

declare module "@tanstack/react-table" {
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Human title, used by the header and the Columns menu. */
    label?: string;
    /** Header/cell classes, e.g. `w-px` for shrink-to-fit. */
    className?: string;
    /** Small icon before the label in the header (a React node, so server pages can pass it). */
    icon?: ReactNode;
    /** Leave the header empty (action columns). */
    hideHeader?: boolean;
  }
}

/**
 * Generic table for the dashboard. Sorting is server-side: a column with `enableSorting` gets a header button that
 * writes `?sort=&dir=` to the URL (the page sorts before paginating); the table only shows the current `sort`.
 * Columns with `enableHiding !== false` appear in the "Columns" menu; the choice is kept per `tableId` in localStorage.
 */
export function DataTable<TData>({
  tableId,
  columns,
  data,
  sort,
  defaultSort,
  getRowId,
  rowClassName,
  footerCells,
  initialVisibility,
  toolbarStart,
  toolbarEnd,
}: {
  tableId: string;
  columns: ColumnDef<TData>[];
  data: TData[];
  sort: Sort;
  defaultSort: Sort;
  getRowId?: (row: TData) => string;
  rowClassName?: (row: TData) => string | undefined;
  /** A totals row: one node per column id; hidden columns drop out with the rest of their column. */
  footerCells?: Record<string, ReactNode>;
  initialVisibility?: VisibilityState;
  /** Left of the toolbar row (headline, filters). */
  toolbarStart?: ReactNode;
  /** Right of the toolbar row, after the Columns menu (buttons). */
  toolbarEnd?: ReactNode;
}) {
  const [visibility, setVisibility] = useColumnVisibility(tableId, initialVisibility);
  const table = useReactTable({
    data,
    columns,
    getRowId,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    state: { columnVisibility: visibility },
    onColumnVisibilityChange: setVisibility,
  });

  const hideable = table.getAllLeafColumns().filter((c) => c.getCanHide());

  return (
    <div className="space-y-4">
      <TableToolbar
        start={toolbarStart}
        end={
          <>
            {hideable.length > 0 && <ViewOptions columns={hideable} />}
            {toolbarEnd}
          </>
        }
      />
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => {
                const meta = header.column.columnDef.meta;
                return (
                  <TableHead key={header.id} className={meta?.className}>
                    {header.isPlaceholder ? null : header.column.columnDef.enableSorting ? (
                      <SortHeader
                        id={header.column.id}
                        title={meta?.label ?? header.column.id}
                        icon={meta?.icon}
                        sort={sort}
                        defaultSort={defaultSort}
                        align={meta?.className?.includes("text-right") ? "right" : "left"}
                      />
                    ) : meta?.hideHeader ? null : (
                      <HeaderLabel icon={meta?.icon}>{meta?.label ?? header.column.id}</HeaderLabel>
                    )}
                  </TableHead>
                );
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.id} className={cn(rowClassName?.(row.original))}>
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id} className={cell.column.columnDef.meta?.className}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
        {footerCells && (
          <TableFooter>
            <TableRow>
              {table.getVisibleLeafColumns().map((col) => (
                <TableCell key={col.id} className={col.columnDef.meta?.className}>
                  {footerCells[col.id]}
                </TableCell>
              ))}
            </TableRow>
          </TableFooter>
        )}
      </Table>
    </div>
  );
}
