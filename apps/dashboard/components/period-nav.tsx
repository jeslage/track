import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { RangeToggle } from "@/components/range-toggle";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/buckets";
import { linkButton } from "@/lib/link-button";
import type { Period } from "@/lib/period";

/** Week/Month toggle with prev, next and "today" links. The state lives in the URL (`?range=&date=`). */
export async function PeriodNav({
  period,
  path = "/",
  extra = {},
}: {
  period: Period;
  path?: string;
  /** Other search params to keep (e.g. `tab`). */
  extra?: Record<string, string>;
}) {
  const t = await getTranslations("dashboard.periodNav");
  const href = (range: string, date?: string) => {
    const qs = new URLSearchParams({ ...extra, range });
    if (date) qs.set("date", date);
    return `${path}?${qs}`;
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <RangeToggle
        value={period.range}
        hrefs={{
          week: href("week", formatDate(period.zone, period.from)),
          month: href("month", formatDate(period.zone, period.from)),
        }}
      />

      <Link
        href={href(period.range, period.prev)}
        aria-label={t(period.range === "week" ? "previousWeek" : "previousMonth")}
        className={linkButton({ variant: "outline", size: "icon-sm" })}
      >
        <CaretLeftIcon />
      </Link>

      <span className="min-w-44 text-center text-sm font-medium">{period.label}</span>

      {period.next ? (
        <Link
          href={href(period.range, period.next)}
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
        <Link href={href(period.range)} className={linkButton({ variant: "outline", size: "sm" })}>
          {t("today")}
        </Link>
      )}
    </div>
  );
}
