"use client";

import { ClockIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { formatTime, parseTime, stepTime, type TimeOfDay } from "@/lib/day-picker";

/**
 * A time of day in one text field: type `930`, `9:30` or `14` and leave the field (or press Enter); ↑/↓ move by five
 * minutes. Not a native time input (those split hours and minutes and differ per browser).
 */
export function TimePicker({
  value,
  onChange,
  invalid,
  id,
  label,
}: {
  value?: TimeOfDay;
  onChange: (hour: number, minute: number) => void;
  invalid?: boolean;
  id?: string;
  label: string;
}) {
  // While typing, the draft is shown; otherwise the value, so outside changes (a new day, a reset) always show.
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const parsed = draft === null ? undefined : parseTime(draft);
    if (parsed) onChange(parsed.hour, parsed.minute);
    setDraft(null);
  };
  const step = (dir: 1 | -1) => {
    const base = (draft !== null ? parseTime(draft) : undefined) ?? value ?? { hour: 0, minute: 0 };
    const next = stepTime(base, dir);
    onChange(next.hour, next.minute);
    setDraft(null);
  };
  return (
    <div className="relative">
      <ClockIcon className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-2.5 size-4 text-muted-foreground" />
      <Input
        id={id}
        aria-label={label}
        aria-invalid={invalid}
        inputMode="numeric"
        autoComplete="off"
        placeholder="HH:MM"
        className="pl-8 tabular-nums"
        value={draft ?? (value ? formatTime(value) : "")}
        onFocus={(e) => {
          setDraft(value ? formatTime(value) : "");
          e.currentTarget.select();
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            // Enter confirms the time, not the whole form.
            e.preventDefault();
            commit();
          } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            step(e.key === "ArrowUp" ? 1 : -1);
          }
        }}
      />
    </div>
  );
}
