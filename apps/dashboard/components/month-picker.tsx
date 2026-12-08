"use client";

import { CalendarBlankIcon, CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import { dayKey } from "@track/core/pure";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { pickerTrigger } from "@/components/picker-trigger";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useZone } from "@/components/zone-context";
import { joinMonth, labelMonth, splitMonth } from "@/lib/day-picker";
import { intlTag } from "@/lib/locales";
import { cn } from "@/lib/utils";

/** A month as `YYYY-MM`: a year stepper over a grid of the twelve months. */
export function MonthPicker({
  value,
  onChange,
  onBlur,
  invalid,
  id,
}: {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  invalid?: boolean;
  id?: string;
}) {
  const t = useTranslations("entries.pickers");
  const zone = useZone();
  const locale = useLocale();
  const months = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) =>
        new Date(2000, i, 1, 12).toLocaleDateString(intlTag(locale), { month: "short" }),
      ),
    [locale],
  );
  const [open, setOpen] = useState(false);
  const selected = splitMonth(value);
  const thisMonth = splitMonth(dayKey(zone, new Date()).slice(0, 7))!;
  const [year, setYear] = useState((selected ?? thisMonth)[0]);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setYear((selected ?? thisMonth)[0]);
        else onBlur?.();
      }}
    >
      <PopoverTrigger id={id} type="button" aria-invalid={invalid} className={cn(pickerTrigger, "w-44")}>
        <CalendarBlankIcon />
        {labelMonth(value, locale) || <span className="text-muted-foreground">{t("pickMonth")}</span>}
      </PopoverTrigger>
      <PopoverContent className="w-64 gap-3 p-3" align="start">
        <div className="flex items-center justify-between">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("previousYear")}
            onClick={() => setYear(year - 1)}
          >
            <CaretLeftIcon />
          </Button>
          <span className="text-sm font-medium tabular-nums">{year}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("nextYear")}
            onClick={() => setYear(year + 1)}
          >
            <CaretRightIcon />
          </Button>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {months.map((name, i) => {
            const isSelected = selected?.[0] === year && selected[1] === i + 1;
            const isNow = thisMonth[0] === year && thisMonth[1] === i + 1;
            return (
              <Button
                key={name}
                type="button"
                size="sm"
                variant={isSelected ? "default" : isNow ? "secondary" : "ghost"}
                aria-pressed={isSelected}
                onClick={() => {
                  onChange(joinMonth(year, i + 1));
                  setOpen(false);
                  onBlur?.();
                }}
              >
                {name}
              </Button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
