import { clock, formatDuration } from "@track/core";
import Link from "next/link";
import { ClientBadge } from "@/components/client-badge";
import { EntryActions } from "@/components/entry-actions";
import { PingDot } from "@/components/ping-dot";
import { ProjectKey } from "@/components/project-key";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { TimerEntry } from "@/lib/data";

const DATE: Intl.DateTimeFormatOptions = {
  weekday: "short",
  day: "2-digit",
  month: "short",
  year: "numeric",
};

/**
 * Timers as a table: the optional Project column, Date, Time, Duration, the optional Client column, Description (takes
 * the leftover width) and Tags. `showProject` adds a project column linking to the project page, `showClient` a client
 * column; `editable` adds a row menu (edit, delete) that needs the layout's `EntryEditorProvider`.
 */
export function EntriesTable({
  entries,
  showProject = false,
  showClient = false,
  editable = false,
  empty = "No timers yet.",
}: {
  entries: TimerEntry[];
  showProject?: boolean;
  showClient?: boolean;
  editable?: boolean;
  empty?: string;
}) {
  if (entries.length === 0) {
    return <p className="text-muted-foreground text-sm">{empty}</p>;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          {showProject && <TableHead className="w-px">Project</TableHead>}
          <TableHead className="w-px">Date</TableHead>
          <TableHead className="w-px">Time</TableHead>
          <TableHead className="w-px text-right">Duration</TableHead>
          {showClient && <TableHead className="w-px">Client</TableHead>}
          <TableHead>Description</TableHead>
          <TableHead className="w-px">Tags</TableHead>
          {editable && <TableHead className="w-10" />}
        </TableRow>
      </TableHeader>
      <TableBody>
        {entries.map((e) => (
          <TableRow key={e.id}>
            {showProject && (
              <TableCell>
                <Link href={`/projects/${e.key}`} className="group inline-flex items-center gap-2">
                  <ProjectKey value={e.key} color={e.clientColor} />
                  <span className="underline-offset-4 group-hover:underline">{e.project}</span>
                </Link>
              </TableCell>
            )}
            <TableCell>{new Date(e.startedAt).toLocaleDateString("en-GB", DATE)}</TableCell>
            <TableCell className="tabular-nums">
              {clock(e.startedAt)} – {e.endedAt ? clock(e.endedAt) : "now"}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {e.running && <PingDot className="mr-2 inline-flex" />}
              {formatDuration(e.durationMs)}
            </TableCell>
            {showClient && (
              <TableCell>
                {e.client ? (
                  <ClientBadge
                    name={e.client}
                    color={e.clientColor}
                    href={e.clientSlug && `/clients/${e.clientSlug}`}
                  />
                ) : (
                  "–"
                )}
              </TableCell>
            )}
            <TableCell className="max-w-0 truncate">{e.description ?? "–"}</TableCell>
            <TableCell className="space-x-1">
              {e.tags.map((tag) => (
                <Badge key={tag} variant="outline">
                  {tag}
                </Badge>
              ))}
            </TableCell>
            {editable && (
              <TableCell className="text-right">
                <EntryActions entry={e} />
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
