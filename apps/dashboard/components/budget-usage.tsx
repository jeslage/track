import { formatDuration, formatHours } from "@track/core";
import { getLocale } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { usageLevel } from "@/lib/hours";
import { intlTag } from "@/lib/locales";
import { cn } from "@/lib/utils";

const STYLE = {
  ok: "",
  warn: "bg-amber-500/15 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400",
  over: "",
} as const;
const VARIANT = { ok: "secondary", warn: "secondary", over: "destructive" } as const;

/** Tracked time with the plan and its usage when there is one: "12h 30m / 40h  31%". */
export async function TrackedOfPlanned({
  trackedMs,
  plannedMinutes,
  share,
  size = "default",
}: {
  trackedMs: number;
  plannedMinutes: number | null;
  share: number | null;
  size?: "default" | "lg";
}) {
  const tag = intlTag(await getLocale());
  return (
    <span className="inline-flex items-center justify-end gap-2">
      <span className="tabular-nums">
        {formatDuration(trackedMs, tag)}
        {plannedMinutes ? <span className="text-muted-foreground"> / {formatHours(plannedMinutes, tag)}</span> : null}
      </span>
      {plannedMinutes ? <BudgetUsage share={share} size={size} /> : null}
    </span>
  );
}

/** Share of the planned hours already used, as a badge: neutral, amber from 80%, red over 100%. "–" without a budget. */
export function BudgetUsage({
  share,
  size = "default",
  className,
}: {
  share: number | null;
  size?: "default" | "lg";
  className?: string;
}) {
  if (share === null) return <span className="text-muted-foreground">–</span>;
  const level = usageLevel(share);
  return (
    <Badge
      variant={VARIANT[level]}
      className={cn("tabular-nums", size === "lg" && "h-7 px-3 text-base", STYLE[level], className)}
    >
      {Math.round(share * 100)}%
    </Badge>
  );
}
