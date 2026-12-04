"use client";

import { CalendarBlankIcon } from "@phosphor-icons/react";
import { dayKey } from "@track/core/pure";
import { useState } from "react";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useZone } from "@/components/zone-context";
import { dateToDay, dayToDate } from "@/lib/day-picker";

/** One calendar day (`YYYY-MM-DD`, "" = empty), not after `max` (default: today in the person's zone). */
export function DatePicker({
  value,
  onChange,
  onBlur,
  max,
  invalid,
  id,
}: {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  max?: string;
  invalid?: boolean;
  id?: string;
}) {
  const zone = useZone();
  const [open, setOpen] = useState(false);
  const today = dayKey(zone, new Date());
  const limit = max ?? today;
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) onBlur?.();
      }}
    >
      <PopoverTrigger
        id={id}
        type="button"
        aria-invalid={invalid}
        // The same look as <Input>, so the day and the times line up as one form.
        className="flex h-9 w-full min-w-0 items-center gap-2 rounded-3xl border border-transparent bg-input/50 px-3 py-1 text-left text-sm outline-none transition-[color,box-shadow,background-color] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"
      >
        <CalendarBlankIcon />
        {value ? (
          dayToDate(value).toLocaleDateString("en-GB", {
            weekday: "short",
            day: "numeric",
            month: "short",
            year: "numeric",
          })
        ) : (
          <span className="text-muted-foreground">Pick a day</span>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          weekStartsOn={1}
          today={dayToDate(today)}
          defaultMonth={dayToDate(value || today)}
          selected={value ? dayToDate(value) : undefined}
          disabled={{ after: dayToDate(limit) }}
          onSelect={(date) => {
            if (!date) return;
            onChange(dateToDay(date));
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
