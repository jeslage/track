import { formatDuration } from "@track/core";
import { dayStart, formatDay, type Zone } from "@track/core/pure";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/empty-state";
import { ProjectKey } from "@/components/project-key";
import type { TimerEntry } from "@/lib/data";
import { intlTag } from "@/lib/locales";
import { colorShares, sumByDayProject } from "@/lib/timeline";

const DAY: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long", year: "numeric" };

/**
 * Entries summed per day and project, for booking the hours somewhere else: one section per day (newest first, with
 * the day's total) and a row per project with its total, number of entries and the descriptions joined. A server
 * component; read only, since a row stands for several entries. `entries` are what the page has (whole days).
 */
export async function EntriesDailySummary({
  zone,
  entries,
  empty,
}: {
  zone: Zone;
  entries: TimerEntry[];
  empty?: string;
}) {
  const t = await getTranslations("entries");
  const tag = intlTag(await getLocale());
  if (entries.length === 0)
    return <EmptyState title={t("table.emptyTitle")} description={empty ?? t("table.emptyDefault")} />;

  return (
    <div className="space-y-8">
      {sumByDayProject(entries, zone).map((day) => (
        <section key={day.day} aria-label={day.day} className="max-w-5xl">
          <header className="bg-background/90 sticky top-0 z-10 flex items-baseline justify-between border-b py-2 backdrop-blur">
            <h3 className="font-semibold">{formatDay(zone, dayStart(zone, day.day), DAY, tag)}</h3>
            <div className="flex items-center gap-3">
              <span className="text-muted-foreground text-sm tabular-nums">{formatDuration(day.totalMs, tag)}</span>
              {/* how the day split across clients, like the timeline's */}
              <div aria-hidden className="bg-muted flex h-1.5 w-24 overflow-hidden rounded-full">
                {colorShares(day.rows.map((r) => ({ clientColor: r.clientColor, durationMs: r.totalMs }))).map((s) => (
                  <span
                    key={s.color ?? "none"}
                    style={{ flexGrow: s.ms, backgroundColor: s.color ?? "var(--muted-foreground)" }}
                  />
                ))}
              </div>
            </div>
          </header>
          <ul>
            {day.rows.map((row) => (
              <li
                key={`${row.projectId}-${row.person ?? ""}`}
                className="not-last:border-border/40 flex items-start gap-4 py-3 not-last:border-b"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <ProjectKey value={row.key} color={row.clientColor} className="shrink-0" />
                    <p className="min-w-0 truncate text-sm font-medium">
                      {row.project}
                      {row.person && <span className="text-muted-foreground font-normal"> · {row.person}</span>}
                    </p>
                  </div>
                  {row.descriptions.length > 0 && (
                    <p className="text-muted-foreground text-sm break-words">{row.descriptions.join("; ")}</p>
                  )}
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-medium tabular-nums">
                    {formatDuration(row.totalMs, tag)}
                    {row.running && (
                      <span className="text-muted-foreground text-xs font-normal"> · {t("daily.running")}</span>
                    )}
                  </p>
                  <p className="text-muted-foreground text-xs">{t("daily.entries", { count: row.count })}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
