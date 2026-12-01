import { formatDuration } from "@track/core";
import { dayStart, formatClock, formatDay, type Zone } from "@track/core/pure";
import Link from "next/link";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/empty-state";
import { EntryActions } from "@/components/entry-actions";
import { PingDot } from "@/components/ping-dot";
import { ProjectKey } from "@/components/project-key";
import type { TimerEntry } from "@/lib/data";
import { groupByDay } from "@/lib/timeline";

const DAY: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long", year: "numeric" };

/**
 * Entries as a timeline: one section per day (newest first, with the day's total), each entry on a rail with its
 * start and end time, and idle gaps in between. A server component, so core's formatting stays out of the client
 * bundle; the row menu (`EntryActions`) is the only client part and needs the layout's `EntryEditorProvider`.
 * `entries` must be newest first.
 */
export function EntriesTimeline({
  zone,
  entries,
  empty = "Nothing has been tracked yet.",
  editable = false,
}: {
  zone: Zone;
  entries: TimerEntry[];
  empty?: string;
  editable?: boolean;
}) {
  if (entries.length === 0) return <EmptyState title="No entries" description={empty} />;

  return (
    <div className="space-y-8">
      {groupByDay(entries, zone).map((group) => (
        <section key={group.day} aria-label={group.day}>
          <header className="bg-background/90 sticky top-0 z-10 flex items-baseline justify-between border-b py-2 backdrop-blur">
            <h3 className="font-semibold">{formatDay(zone, dayStart(zone, group.day), DAY)}</h3>
            <span className="text-muted-foreground text-sm tabular-nums">{formatDuration(group.totalMs)}</span>
          </header>
          <ol className="border-border ml-1.5 border-l">
            {group.items.map((item) =>
              item.kind === "gap" ? (
                <li
                  key={`gap-${item.until}`}
                  className="text-muted-foreground relative flex items-center gap-1.5 py-0 pl-6 text-xs"
                >
                  {/* cuts the solid rail and draws a zig zag across it: the timeline is interrupted here */}
                  <span aria-hidden className="bg-background absolute inset-y-0 -left-px w-px" />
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
                  {formatDuration(item.ms)} idle
                </li>
              ) : (
                <Row key={item.entry.id} entry={item.entry} zone={zone} editable={editable} />
              ),
            )}
          </ol>
        </section>
      ))}
    </div>
  );
}

function Row({ entry: e, zone, editable }: { entry: TimerEntry; zone: Zone; editable: boolean }): ReactNode {
  return (
    <li className="relative flex items-start gap-4 py-3 pl-6">
      <div className="grid min-w-0 flex-1 grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-x-2 gap-y-1">
        {/* first column: the times, with the rail's dot centered on them (24px = pl-6, plus half the dot) */}
        <span className="text-muted-foreground relative text-xs tabular-nums">
          <span
            aria-hidden
            className="ring-background absolute top-1/2 -left-[29px] size-2.5 -translate-y-1/2 rounded-full ring-4"
            style={{ backgroundColor: e.clientColor ?? "var(--muted-foreground)" }}
          />
          {formatClock(zone, e.startedAt)} – {e.endedAt ? formatClock(zone, e.endedAt) : "now"}
        </span>
        {/* second column: the project, then the description below it */}
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/projects/${e.key}`} className="group inline-flex items-center gap-2">
            <ProjectKey value={e.key} color={e.clientColor} />
            <span className="font-medium underline-offset-4 group-hover:underline">{e.project}</span>
          </Link>
          {e.person && <span className="text-muted-foreground text-xs">{e.person}</span>}
        </div>
        {e.description && (
          <p className="text-muted-foreground col-start-2 self-start text-sm break-words">{e.description}</p>
        )}
      </div>
      <span className="font-semibold tabular-nums">
        {e.running && <PingDot className="mr-2 inline-flex" />}
        {formatDuration(e.durationMs)}
      </span>
      {editable && <div className="w-8">{e.own ? <EntryActions entry={e} /> : null}</div>}
    </li>
  );
}
