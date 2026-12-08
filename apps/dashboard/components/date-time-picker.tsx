"use client";

import { CalendarBlankIcon, XIcon } from "@phosphor-icons/react";
import { dayKey } from "@track/core/pure";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { pickerTrigger } from "@/components/picker-trigger";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useNowInput, useZone } from "@/components/zone-context";
import { calendarLocale } from "@/lib/date-locale";
import {
  clampInput,
  dateToDay,
  dayToDate,
  hourLimit,
  joinInput,
  labelInput,
  minuteLimit,
  minuteOptions,
  splitInput,
} from "@/lib/day-picker";

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * A date and time as one `YYYY-MM-DDTHH:mm` string on the person's clock ("" = empty). `max` holds it to a latest
 * moment; the default is now, because nobody tracks time in the future. `optional` adds a Clear button.
 */
export function DateTimePicker({
  value,
  onChange,
  onBlur,
  max,
  invalid,
  optional,
  id,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  max?: string;
  invalid?: boolean;
  optional?: boolean;
  id?: string;
  placeholder?: string;
}) {
  const t = useTranslations("entries.pickers");
  const zone = useZone();
  const locale = useLocale();
  const now = useNowInput();
  const limit = max ?? now;
  const [open, setOpen] = useState(false);
  const parts = splitInput(value);
  const today = dayKey(zone, new Date());
  const limitDay = splitInput(limit)?.day ?? today;

  // Picking a day keeps the time (or takes the current time on a first pick), then holds the result to the limit.
  const pickDay = (day: string) => {
    const h = parts?.hour ?? Number(now.slice(11, 13));
    const m = parts?.minute ?? Number(now.slice(14, 16));
    onChange(clampInput(joinInput(day, h, m), limit));
  };
  const pickTime = (hour: number, minute: number) => {
    if (parts) onChange(clampInput(joinInput(parts.day, hour, minute), limit));
  };

  const hours = Array.from({ length: hourLimit(parts?.day ?? "", limit) + 1 }, (_, i) => i);
  const minutes = parts
    ? minuteOptions(parts.minute).filter((m) => m <= minuteLimit(parts.day, parts.hour, limit))
    : [];
  const hourItems = hours.map((h) => ({ value: String(h), label: pad(h) }));
  const minuteItems = minutes.map((m) => ({ value: String(m), label: pad(m) }));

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
          labelInput(value, locale)
        ) : (
          <span className="text-muted-foreground">{placeholder ?? t("pickDateTime")}</span>
        )}
      </PopoverTrigger>

      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          locale={calendarLocale(locale)}
          mode="single"
          weekStartsOn={1}
          today={dayToDate(today)}
          defaultMonth={dayToDate(parts?.day ?? today)}
          selected={parts ? dayToDate(parts.day) : undefined}
          disabled={{ after: dayToDate(limitDay) }}
          onSelect={(date) => date && pickDay(dateToDay(date))}
        />
        <div className="flex items-center gap-2 border-t p-2">
          <Select
            items={hourItems}
            value={parts ? String(parts.hour) : null}
            disabled={!parts}
            onValueChange={(v) => parts && pickTime(Number(v), parts.minute)}
          >
            <SelectTrigger aria-label={t("hour")} className="w-20">
              <SelectValue placeholder="HH" />
            </SelectTrigger>
            <SelectContent>
              {hourItems.map((i) => (
                <SelectItem key={i.value} value={i.value}>
                  {i.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span aria-hidden>:</span>
          <Select
            items={minuteItems}
            value={parts ? String(parts.minute) : null}
            disabled={!parts}
            onValueChange={(v) => parts && pickTime(parts.hour, Number(v))}
          >
            <SelectTrigger aria-label={t("minute")} className="w-20">
              <SelectValue placeholder="MM" />
            </SelectTrigger>
            <SelectContent>
              {minuteItems.map((i) => (
                <SelectItem key={i.value} value={i.value}>
                  {i.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="ml-auto flex gap-1">
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange(clampInput(now, limit))}>
              {t("now")}
            </Button>
            {optional && (
              <Button type="button" variant="ghost" size="sm" disabled={!value} onClick={() => onChange("")}>
                <XIcon /> {t("clear")}
              </Button>
            )}
            <Button type="button" size="sm" onClick={() => setOpen(false)}>
              {t("done")}
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
