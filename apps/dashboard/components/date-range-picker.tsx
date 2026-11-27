"use client";

import { CalendarBlankIcon, XIcon } from "@phosphor-icons/react";
import { useState } from "react";
import type { DateRange } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

// The calendar works on plain days, so these are the browser's own calendar dates: no zone, no instants.
const parseDate = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const formatDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const show = (s: string) =>
  parseDate(s).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

/** A date range as two `YYYY-MM-DD` strings ("" = open). Either bound may be empty. */
export function DateRangePicker({
  from,
  to,
  onChange,
  invalid,
  id,
}: {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
  invalid?: boolean;
  id?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected: DateRange | undefined = from
    ? { from: parseDate(from), to: to ? parseDate(to) : undefined }
    : undefined;

  const label =
    from && to ? `${show(from)} – ${show(to)}` : from ? `From ${show(from)}` : to ? `Until ${show(to)}` : null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            type="button"
            variant="secondary"
            aria-invalid={invalid}
            className={cn("w-72 justify-start font-normal", invalid && "border-destructive")}
          />
        }
      >
        <CalendarBlankIcon />
        {label ?? "Any date"}
      </PopoverTrigger>

      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="range"
          numberOfMonths={2}
          weekStartsOn={1}
          defaultMonth={selected?.from ?? new Date()}
          selected={selected}
          onSelect={(range) =>
            onChange(range?.from ? formatDate(range.from) : "", range?.to ? formatDate(range.to) : "")
          }
        />
        <div className="flex justify-end gap-2 border-t p-2">
          <Button type="button" variant="ghost" size="sm" disabled={!label} onClick={() => onChange("", "")}>
            <XIcon /> Clear
          </Button>
          <Button type="button" size="sm" onClick={() => setOpen(false)}>
            Done
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
