"use client";

import {
  CalendarBlankIcon,
  ClockIcon,
  FolderIcon,
  TagIcon,
  TextAlignLeftIcon,
  TimerIcon,
  UserIcon,
} from "@phosphor-icons/react";
import type { ColumnDef, VisibilityState } from "@tanstack/react-table";
import Link from "next/link";
import { type ReactNode, useMemo } from "react";
import { ClientBadge } from "@/components/client-badge";
import { DataTable } from "@/components/data-table/data-table";
import { EntryActions } from "@/components/entry-actions";
import { PingDot } from "@/components/ping-dot";
import { ProjectKey } from "@/components/project-key";
import { Badge } from "@/components/ui/badge";
import type { TimerEntry } from "@/lib/data";
import { ENTRY_DEFAULT_SORT } from "@/lib/entry-sort";
import type { Sort } from "@/lib/sort";

/** An entry plus the labels the server formatted (core's time formatting stays out of client bundles). */
export type EntryRow = { entry: TimerEntry; date: string; time: string; duration: string };

function columns(opts: {
  showProject: boolean;
  showClient: boolean;
  showPerson: boolean;
  editable: boolean;
}): ColumnDef<EntryRow>[] {
  const cols: ColumnDef<EntryRow>[] = [];
  if (opts.showProject) {
    cols.push({
      id: "project",
      enableHiding: false,
      meta: { label: "Project", icon: <FolderIcon />, className: "w-px" },
      enableSorting: true,
      cell: ({
        row: {
          original: { entry: e },
        },
      }) => (
        <Link href={`/projects/${e.key}`} className="group inline-flex items-center gap-2">
          <ProjectKey value={e.key} color={e.clientColor} />
          <span className="font-medium underline-offset-4 group-hover:underline">{e.project}</span>
        </Link>
      ),
    });
  }
  cols.push(
    {
      id: "date",
      enableHiding: false,
      meta: { label: "Date", icon: <CalendarBlankIcon />, className: "w-px" },
      enableSorting: true,
      cell: ({ row }) => <span className="text-muted-foreground">{row.original.date}</span>,
    },
    {
      id: "time",
      meta: { label: "Time", icon: <ClockIcon />, className: "w-px tabular-nums" },
      cell: ({ row }) => <span className="text-muted-foreground">{row.original.time}</span>,
    },
    {
      id: "duration",
      enableHiding: false,
      meta: { label: "Duration", icon: <TimerIcon />, className: "w-px text-right tabular-nums" },
      enableSorting: true,
      cell: ({ row: { original: r } }) => (
        <span className="text-foreground font-semibold">
          {r.entry.running && <PingDot className="mr-2 inline-flex" />}
          {r.duration}
        </span>
      ),
    },
  );
  if (opts.showClient) {
    cols.push({
      id: "client",
      meta: { label: "Client", icon: <UserIcon />, className: "w-px" },
      enableSorting: true,
      cell: ({
        row: {
          original: { entry: e },
        },
      }) =>
        e.client ? (
          <ClientBadge name={e.client} color={e.clientColor} href={e.clientSlug && `/clients/${e.clientSlug}`} />
        ) : (
          "–"
        ),
    });
  }
  if (opts.showPerson) {
    cols.push({
      id: "person",
      meta: { label: "Person", icon: <UserIcon />, className: "w-px" },
      cell: ({ row }) => <span className="text-muted-foreground">{row.original.entry.person ?? "You"}</span>,
    });
  }
  cols.push(
    {
      id: "description",
      meta: { label: "Description", icon: <TextAlignLeftIcon />, className: "max-w-0 truncate" },
      enableSorting: true,
      cell: ({ row }) => <span className="text-muted-foreground">{row.original.entry.description ?? "–"}</span>,
    },
    {
      id: "tags",
      meta: { label: "Tags", icon: <TagIcon />, className: "w-px space-x-1" },
      cell: ({ row }) =>
        row.original.entry.tags.map((tag) => (
          <Badge key={tag} variant="outline">
            {tag}
          </Badge>
        )),
    },
  );
  if (opts.editable) {
    cols.push({
      id: "actions",
      meta: { label: "Actions", className: "w-10 text-right", hideHeader: true },
      enableHiding: false,
      // Only your own entries can be changed: somebody else's has no menu.
      cell: ({ row }) => (row.original.entry.own ? <EntryActions entry={row.original.entry} /> : null),
    });
  }
  return cols;
}

export function EntriesDataTable({
  tableId,
  rows,
  sort,
  showProject,
  showClient,
  editable,
  initialVisibility,
  toolbarStart,
  toolbarEnd,
}: {
  tableId: string;
  rows: EntryRow[];
  sort: Sort;
  showProject: boolean;
  showClient: boolean;
  editable: boolean;
  initialVisibility: VisibilityState;
  toolbarStart?: ReactNode;
  toolbarEnd?: ReactNode;
}) {
  const showPerson = rows.some((r) => r.entry.person !== null);
  const cols = useMemo(
    () => columns({ showProject, showClient, showPerson, editable }),
    [showProject, showClient, showPerson, editable],
  );
  return (
    <DataTable
      tableId={tableId}
      columns={cols}
      data={rows}
      getRowId={(r) => r.entry.id}
      sort={sort}
      defaultSort={ENTRY_DEFAULT_SORT}
      initialVisibility={initialVisibility}
      toolbarStart={toolbarStart}
      toolbarEnd={toolbarEnd}
    />
  );
}
