import { Clock } from "@phosphor-icons/react/dist/ssr";
import { formatDuration } from "@track/core";
import { dayStart, formatClock, formatDay, type Zone } from "@track/core/pure";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/empty-state";
import { EntryActions } from "@/components/entry-actions";
import { PingDot } from "@/components/ping-dot";
import { ProjectKey } from "@/components/project-key";
import type { TimerEntry } from "@/lib/data";
import { intlTag } from "@/lib/locales";
import { colorShares, entryHeight, gapHeight, groupByDay } from "@/lib/timeline";

const DAY: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long", year: "numeric" };

/**
 * Entries as a timeline: one section per day (newest first, with the day's total), each entry on a rail with its
 * start and end time, and idle gaps in between. A server component, so core's formatting stays out of the client
 * bundle; the row menu (`EntryActions`) is the only client part and needs the layout's `EntryEditorProvider`.
 * `entries` must be newest first.
 */
export async function EntriesTimeline({
  zone,
  entries,
  empty,
  editable = false,
}: {
  zone: Zone;
  entries: TimerEntry[];
  empty?: string;
  editable?: boolean;
}) {
  const t = await getTranslations("entries");
  const tag = intlTag(await getLocale());
  if (entries.length === 0)
    return <EmptyState title={t("table.emptyTitle")} description={empty ?? t("table.emptyDefault")} />;

  return (
    <div className="space-y-8">
      {groupByDay(entries, zone).map((group) => (
        <section key={group.day} aria-label={group.day} className="max-w-5xl">
          <header className="bg-background/90 sticky top-0 z-10 flex items-baseline justify-between border-b py-2 backdrop-blur">
            <h3 className="font-semibold">{formatDay(zone, dayStart(zone, group.day), DAY, tag)}</h3>
            <div className="flex items-center gap-3">
              {/* how the day split across clients */}
              <div aria-hidden className="bg-muted flex h-1.5 w-24 overflow-hidden rounded-full">
                {colorShares(group.items.flatMap((i) => (i.kind === "entry" ? [i.entry] : []))).map((s) => (
                  <span
                    key={s.color ?? "none"}
                    style={{ flexGrow: s.ms, backgroundColor: s.color ?? "var(--muted-foreground)" }}
                  />
                ))}
              </div>
              <span className="text-muted-foreground text-sm tabular-nums">{formatDuration(group.totalMs, tag)}</span>
            </div>
          </header>
          <ol className="isolate ml-2 pt-8 pb-5">
            {group.items.map((item, i) => {
              const above = group.items[i - 1];
              const below = group.items[i + 1];
              return item.kind === "gap" ? (
                <li
                  key={`gap-${item.until}`}
                  className="text-muted-foreground relative flex items-center gap-1.5 py-2 pl-6 text-xs"
                  style={{ minHeight: gapHeight(item.ms) }}
                >
                  {/* no rail here: the timeline is interrupted, a zig zag marks it */}
                  <svg
                    aria-hidden
                    viewBox="0 0 16 8"
                    className="text-border absolute top-1/2 -left-2 h-2 w-4 -translate-y-1/2"
                  >
                    <polyline
                      points="0,4 2,1 5,7 8,1 11,7 14,1 16,4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.25"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  </svg>
                  {t("timeline.idle", { duration: formatDuration(item.ms, tag) })}
                </li>
              ) : (
                <Row
                  key={item.entry.id}
                  entry={item.entry}
                  // no idle time between: this entry's end is the start of the one above it,
                  joinedAbove={above?.kind === "entry"}
                  // same client on both sides of a shared point: it is one dot, no border and no peeking ring
                  sameAbove={above?.kind === "entry" && above.entry.clientId === item.entry.clientId}
                  sameBelow={below?.kind === "entry" && below.entry.clientId === item.entry.clientId}
                  zone={zone}
                  editable={editable}
                  now={t("now")}
                  tag={tag}
                />
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}

function Row({
  entry: e,
  joinedAbove,
  sameAbove,
  sameBelow,
  zone,
  editable,
  now,
  tag,
}: {
  entry: TimerEntry;
  /** The entry right above follows without idle time: its start is this entry's end, so it draws that point. */
  joinedAbove: boolean;
  /** ...and belongs to the same client. */
  sameAbove: boolean;
  /** The entry right below follows without idle time and belongs to the same client. */
  sameBelow: boolean;
  zone: Zone;
  editable: boolean;
  now: string;
  /** `Intl` tag of the viewer's language, for the duration. */
  tag: string;
}): ReactNode {
  const color = e.clientColor ?? "var(--muted-foreground)";
  // points sit on the row's edges and straddle the rail (5px = half a dot); the ring cuts the line around them
  const point = "absolute -left-[5px] size-2.5 rounded-full";
  return (
    <li className="relative flex items-center gap-4 py-3 pl-6" style={{ minHeight: entryHeight(e.durationMs) }}>
      {/* this entry's stretch of the rail, in its client's color, from its end (top) to its start (bottom) */}
      <span
        aria-hidden
        className="absolute inset-y-0 -left-px w-0.5"
        style={{ backgroundColor: e.clientColor ?? "var(--border)" }}
      />
      {/* end point. Where the entry above touches it, that one's start dot covers this spot, so the ring is pushed
          down 6px (past the start dot's 2px border) and peeks out underneath it; drawn once */}
      <span
        aria-hidden
        className={`${point} bg-background ring-background top-0 z-10 border-2 ring-4`}
        style={{
          borderColor: color,
          transform: joinedAbove && !sameAbove ? "translateY(calc(-50% + 6px))" : "translateY(-50%)",
        }}
      />
      {/* start point: where entries touch it is also the end of the one below, drawn once, solid, on top */}
      <span
        aria-hidden
        className={`${point} ring-background z-20 bottom-0 translate-y-1/2 ${sameBelow ? "" : "ring-2"}`}
        style={{ backgroundColor: color }}
      />
      <div className="min-w-0 flex-1 space-y-1.5">
        {/* length and times in one quiet line, above the title */}
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs tabular-nums">
          {e.running ? <PingDot className="inline-flex" /> : <Clock aria-hidden className="size-3.5" />}
          <span className="text-foreground font-medium">{formatDuration(e.durationMs, tag)}</span>
          <span aria-hidden>·</span>
          <span>
            {formatClock(zone, e.startedAt)} – {e.endedAt ? formatClock(zone, e.endedAt) : now}
          </span>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/projects/${e.key}`} className="group inline-flex items-center gap-2">
            <ProjectKey value={e.key} color={e.clientColor} />
            <span className="font-medium underline-offset-4 group-hover:underline">{e.project}</span>
          </Link>
          {e.person && <span className="text-muted-foreground text-xs">{e.person}</span>}
        </div>
        {e.description && <p className="text-muted-foreground text-sm break-words">{e.description}</p>}
      </div>
      {editable && <div className="w-8">{e.own ? <EntryActions entry={e} /> : null}</div>}
    </li>
  );
}
