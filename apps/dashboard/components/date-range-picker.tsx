"use client";

import { CalendarBlankIcon, XIcon } from "@phosphor-icons/react";
import { dayKey } from "@track/core/pure";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import type { DateRange } from "react-day-picker";
import { pickerTrigger } from "@/components/picker-trigger";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useZone } from "@/components/zone-context";
import { calendarLocale } from "@/lib/date-locale";
import { dateToDay, dayToDate } from "@/lib/day-picker";
import { intlTag } from "@/lib/locales";
import { cn } from "@/lib/utils";

const show = (s: string, locale: string) =>
  dayToDate(s).toLocaleDateString(intlTag(locale), {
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
  const t = useTranslations("entries.pickers");
  const zone = useZone();
  const locale = useLocale();
  const today = dayToDate(dayKey(zone, new Date()));
  const [open, setOpen] = useState(false);
  const selected: DateRange | undefined = from
    ? { from: dayToDate(from), to: to ? dayToDate(to) : undefined }
    : undefined;

  const label =
    from && to
      ? `${show(from, locale)} – ${show(to, locale)}`
      : from
        ? t("from", { date: show(from, locale) })
        : to
          ? t("until", { date: show(to, locale) })
          : null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger id={id} type="button" aria-invalid={invalid} className={cn(pickerTrigger, "w-72")}>
        <CalendarBlankIcon />
        {label ?? t("anyDate")}
      </PopoverTrigger>

      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          locale={calendarLocale(locale)}
          mode="range"
          numberOfMonths={2}
          weekStartsOn={1}
          today={today}
          defaultMonth={selected?.from ?? today}
          selected={selected}
          onSelect={(range) => onChange(range?.from ? dateToDay(range.from) : "", range?.to ? dateToDay(range.to) : "")}
        />
        <div className="flex justify-end gap-2 border-t p-2">
          <Button type="button" variant="ghost" size="sm" disabled={!label} onClick={() => onChange("", "")}>
            <XIcon /> {t("clear")}
          </Button>
          <Button type="button" size="sm" onClick={() => setOpen(false)}>
            {t("done")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
