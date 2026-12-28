import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react/dist/ssr";
import { Link, useNavigate } from "@tanstack/react-router";
import { formatDate } from "@track/shared/buckets";
import type { Period } from "@track/shared/period";
import { useTranslations } from "use-intl";
import { RangeToggle } from "@/components/range-toggle";
import { Button } from "@/components/ui/button";
import { linkButton } from "@/lib/link-button";

/** Week/Month toggle with prev, next and "today" links. The state lives in the URL (`?range=&date=`). */
export function PeriodNav({
  period,
  extra = {},
}: {
  period: Period;
  /** Other search params to keep (e.g. `tab`). */
  extra?: Record<string, string>;
}) {
  const t = useTranslations("dashboard.periodNav");
  const navigate = useNavigate();
  /** The same page with another period; `extra` (tab, ...) stays. */
  const search = (range: string, date?: string): Record<string, string> => ({
    ...extra,
    range,
    ...(date ? { date } : {}),
  });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <RangeToggle
        value={period.range}
        onChange={(range) =>
          navigate({ to: ".", search: search(range, formatDate(period.zone, period.from)) as never })
        }
      />

      <Link
        to="."
        search={search(period.range, period.prev)}
        aria-label={t(period.range === "week" ? "previousWeek" : "previousMonth")}
        className={linkButton({ variant: "outline", size: "icon-sm" })}
      >
        <CaretLeftIcon />
      </Link>

      <span className="min-w-44 text-center text-sm font-medium">{period.label}</span>

      {period.next ? (
        <Link
          to="."
          search={search(period.range, period.next)}
          aria-label={t(period.range === "week" ? "nextWeek" : "nextMonth")}
          className={linkButton({ variant: "outline", size: "icon-sm" })}
        >
          <CaretRightIcon />
        </Link>
      ) : (
        <Button
          variant="outline"
          size="icon-sm"
          disabled
          aria-label={t(period.range === "week" ? "nextWeek" : "nextMonth")}
        >
          <CaretRightIcon />
        </Button>
      )}

      {!period.includesToday && (
        <Link to="." search={search(period.range)} className={linkButton({ variant: "outline", size: "sm" })}>
          {t("today")}
        </Link>
      )}
    </div>
  );
}
