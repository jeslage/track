"use client";

import { SlidersHorizontalIcon } from "@phosphor-icons/react";
import type { Column } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** "Columns" menu: one checkbox per hideable column. Stays open while toggling. */
export function ViewOptions<TData>({ columns }: { columns: Column<TData, unknown>[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Columns" />}>
        <SlidersHorizontalIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto">
        {columns.map((c) => (
          <DropdownMenuCheckboxItem
            key={c.id}
            checked={c.getIsVisible()}
            closeOnClick={false}
            onCheckedChange={(v) => c.toggleVisibility(!!v)}
          >
            {c.columnDef.meta?.icon && (
              <span className="text-muted-foreground [&_svg]:size-4">{c.columnDef.meta.icon}</span>
            )}
            {c.columnDef.meta?.label ?? c.id}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
