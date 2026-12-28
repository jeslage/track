import type { Layout, RowKind, WidgetId } from "@track/shared/dashboard-layout";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The grid of a row: one column on narrow screens, the row's own count from `lg` up (as the page always did). */
export const rowClass: Record<RowKind, string> = {
  full: "grid grid-cols-1 gap-4",
  two: "grid grid-cols-1 gap-4 lg:grid-cols-2",
  three: "grid grid-cols-1 gap-4 lg:grid-cols-3",
};

/** The saved dashboard, read only. A slot left empty keeps its place on wide screens and takes none on narrow ones. */
export function DashboardView({ layout, widgets }: { layout: Layout; widgets: Partial<Record<WidgetId, ReactNode>> }) {
  return (
    <div className="space-y-4">
      {layout.rows.map((row) => {
        if (row.slots.every((s) => s === null || !widgets[s])) return null;
        return (
          <div key={row.id} className={rowClass[row.kind]}>
            {row.slots.map((slot, i) => {
              const node = slot ? widgets[slot] : null;
              const key = `${row.id}:${i}`;
              return node ? (
                <div key={key} className="*:h-full">
                  {node}
                </div>
              ) : (
                <div key={key} className={cn("hidden", row.kind !== "full" && "lg:block")} />
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
