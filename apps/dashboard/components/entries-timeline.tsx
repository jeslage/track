import { formatDuration } from "@track/core";
import { dayStart, formatClock, formatDay, type Zone } from "@track/core/pure";
import Link from "next/link";
import type { ReactNode } from "react";
import { ClientBadge } from "@/components/client-badge";
import { EmptyState } from "@/components/empty-state";
import { EntryActions } from "@/components/entry-actions";
import { PingDot } from "@/components/ping-dot";
import { ProjectKey } from "@/components/project-key";
import { Badge } from "@/components/ui/badge";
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
  showClient = true,
}: {
  zone: Zone;
  entries: TimerEntry[];
  empty?: string;
  editable?: boolean;
  showClient?: boolean;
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
          <ol className="border-border ml-[4.75rem] border-l">
            {group.items.map((item) =>
              item.kind === "gap" ? (
                <li key={`gap-${item.until}`} className="text-muted-foreground py-1 pl-6 text-xs">
                  {formatDuration(item.ms)} idle
                </li>
              ) : (
                <Row key={item.entry.id} entry={item.entry} zone={zone} editable={editable} showClient={showClient} />
              ),
            )}
          </ol>
        </section>
      ))}
    </div>
  );
}

function Row({
  entry: e,
  zone,
  editable,
  showClient,
}: {
  entry: TimerEntry;
  zone: Zone;
  editable: boolean;
  showClient: boolean;
}): ReactNode {
  return (
    <li className="relative flex items-start gap-4 py-3 pl-6">
      <span className="text-muted-foreground absolute top-3.5 -left-[4.75rem] w-16 text-right text-xs tabular-nums">
        {formatClock(zone, e.startedAt)}
        <br />
        {e.endedAt ? formatClock(zone, e.endedAt) : "now"}
      </span>
      <span
        className="ring-background absolute top-4 -left-[5px] size-2.5 rounded-full ring-4"
        style={{ backgroundColor: e.clientColor ?? "var(--muted-foreground)" }}
      />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/projects/${e.key}`} className="group inline-flex items-center gap-2">
            <ProjectKey value={e.key} color={e.clientColor} />
            <span className="font-medium underline-offset-4 group-hover:underline">{e.project}</span>
          </Link>
          {showClient && e.client && (
            <ClientBadge name={e.client} color={e.clientColor} href={e.clientSlug && `/clients/${e.clientSlug}`} />
          )}
          {e.person && <span className="text-muted-foreground text-xs">{e.person}</span>}
          {e.tags.map((tag) => (
            <Badge key={tag} variant="outline">
              {tag}
            </Badge>
          ))}
        </div>
        {e.description && <p className="text-muted-foreground text-sm break-words">{e.description}</p>}
      </div>
      <span className="font-semibold tabular-nums">
        {e.running && <PingDot className="mr-2 inline-flex" />}
        {formatDuration(e.durationMs)}
      </span>
      {editable && <div className="w-8">{e.own ? <EntryActions entry={e} /> : null}</div>}
    </li>
  );
}
