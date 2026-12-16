"use client";

import {
  BriefcaseIcon,
  CalendarBlankIcon,
  ClockIcon,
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
import type { TimerEntry } from "@/lib/data";
import { ENTRY_DEFAULT_SORT } from "@/lib/entry-sort";
import type { Sort } from "@/lib/sort";

/** An entry plus the labels the server formatted (core's time formatting stays out of client bundles). */
export type EntryRow = { entry: TimerEntry; date: string; time: string; duration: string };

/** Column titles and the "You" label, translated on the server. */
export type EntryLabels = {
  project: string;
  date: string;
  time: string;
  duration: string;
  client: string;
  person: string;
  description: string;
  actions: string;
  you: string;
};

function columns(opts: {
  showProject: boolean;
  showClient: boolean;
  showPerson: boolean;
  editable: boolean;
  labels: EntryLabels;
}): ColumnDef<EntryRow>[] {
  const cols: ColumnDef<EntryRow>[] = [];
  if (opts.showProject) {
    cols.push({
      id: "project",
      enableHiding: false,
      meta: { label: opts.labels.project, icon: <BriefcaseIcon />, className: "w-px" },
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
      meta: { label: opts.labels.date, icon: <CalendarBlankIcon />, className: "w-px" },
      enableSorting: true,
      cell: ({ row }) => <span className="text-muted-foreground">{row.original.date}</span>,
    },
    {
      id: "time",
      meta: { label: opts.labels.time, icon: <ClockIcon />, className: "w-px tabular-nums" },
      cell: ({ row }) => <span className="text-muted-foreground">{row.original.time}</span>,
    },
    {
      id: "duration",
      enableHiding: false,
      meta: { label: opts.labels.duration, icon: <TimerIcon />, className: "w-px text-right tabular-nums" },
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
      meta: { label: opts.labels.client, icon: <UserIcon />, className: "w-px" },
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
      meta: { label: opts.labels.person, icon: <UserIcon />, className: "w-px" },
      cell: ({ row }) => <span className="text-muted-foreground">{row.original.entry.person ?? opts.labels.you}</span>,
    });
  }
  cols.push({
    id: "description",
    meta: { label: opts.labels.description, icon: <TextAlignLeftIcon />, className: "max-w-0 truncate" },
    enableSorting: true,
    cell: ({ row }) => <span className="text-muted-foreground">{row.original.entry.description ?? "–"}</span>,
  });
  if (opts.editable) {
    cols.push({
      id: "actions",
      meta: { label: opts.labels.actions, className: "w-10 text-right", hideHeader: true },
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
  labels,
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
  labels: EntryLabels;
}) {
  const showPerson = rows.some((r) => r.entry.person !== null);
  const cols = useMemo(
    () => columns({ showProject, showClient, showPerson, editable, labels }),
    [showProject, showClient, showPerson, editable, labels],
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
