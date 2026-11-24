import { clock, formatDuration } from "@track/core";
import Link from "next/link";
import { ClientBadge } from "@/components/client-badge";
import { PingDot } from "@/components/ping-dot";
import { ProjectKey } from "@/components/project-key";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { TimerEntry } from "@/lib/data";

const DATE: Intl.DateTimeFormatOptions = { weekday: "short", day: "2-digit", month: "short", year: "numeric" };

/** Timers as a table. `showProject` adds a project column linking to the project page. */
export function EntriesTable({
  entries,
  showProject = false,
  empty = "No timers yet.",
}: {
  entries: TimerEntry[];
  showProject?: boolean;
  empty?: string;
}) {
  if (entries.length === 0) return <p className="text-muted-foreground text-sm">{empty}</p>;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          <TableHead>Time</TableHead>
          {showProject && <TableHead>Project</TableHead>}
          {showProject && <TableHead>Client</TableHead>}
          <TableHead>Description</TableHead>
          <TableHead>Tags</TableHead>
          <TableHead className="text-right">Duration</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {entries.map((e) => (
          <TableRow key={e.id}>
            <TableCell>{new Date(e.startedAt).toLocaleDateString("en-GB", DATE)}</TableCell>
            <TableCell className="tabular-nums">
              {clock(e.startedAt)} – {e.endedAt ? clock(e.endedAt) : "now"}
            </TableCell>
            {showProject && (
              <TableCell>
                <Link href={`/projects/${e.key}`} className="group inline-flex items-center gap-2">
                  <ProjectKey value={e.key} color={e.clientColor} />
                  <span className="underline-offset-4 group-hover:underline">{e.project}</span>
                </Link>
              </TableCell>
            )}
            {showProject && (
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
            <TableCell className="max-w-xs truncate">{e.description ?? "–"}</TableCell>
            <TableCell className="space-x-1">
              {e.tags.map((tag) => (
                <Badge key={tag} variant="outline">
                  {tag}
                </Badge>
              ))}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {e.running && <PingDot className="mr-2 inline-flex" />}
              {formatDuration(e.durationMs)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
