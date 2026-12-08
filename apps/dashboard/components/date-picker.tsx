"use client";

import { CalendarBlankIcon } from "@phosphor-icons/react";
import { dayKey } from "@track/core/pure";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { pickerTrigger } from "@/components/picker-trigger";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useZone } from "@/components/zone-context";
import { calendarLocale } from "@/lib/date-locale";
import { dateToDay, dayToDate } from "@/lib/day-picker";
import { intlTag } from "@/lib/locales";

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
  const t = useTranslations("entries.pickers");
  const zone = useZone();
  const locale = useLocale();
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
      <PopoverTrigger id={id} type="button" aria-invalid={invalid} className={pickerTrigger}>
        <CalendarBlankIcon />
        {value ? (
          dayToDate(value).toLocaleDateString(intlTag(locale), {
            weekday: "short",
            day: "numeric",
            month: "short",
            year: "numeric",
          })
        ) : (
          <span className="text-muted-foreground">{t("pickDay")}</span>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          locale={calendarLocale(locale)}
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
