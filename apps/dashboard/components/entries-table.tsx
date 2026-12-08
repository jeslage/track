import { formatDuration } from "@track/core";
import { formatClock, formatDay, type Zone } from "@track/core/pure";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { TableToolbar } from "@/components/data-table/toolbar";
import { EmptyState } from "@/components/empty-state";
import { EntriesDataTable } from "@/components/entries-data-table";
import { readColumnVisibility } from "@/lib/column-visibility";
import type { TimerEntry } from "@/lib/data";
import { ENTRY_DEFAULT_SORT } from "@/lib/entry-sort";
import { intlTag } from "@/lib/locales";
import type { Sort } from "@/lib/sort";

const DATE: Intl.DateTimeFormatOptions = {
  weekday: "short",
  day: "2-digit",
  month: "short",
  year: "numeric",
};

/**
 * Entries as a sortable data table (see `components/data-table`). The server formats the labels; the client table
 * renders them. `sort` is the current `?sort=&dir=` (the page already sorted `entries`); `tableId` keys the saved column
 * visibility. `showProject` adds a project column, `showClient` a client column; `editable` adds a row menu (edit,
 * delete) that needs the layout's `EntryEditorProvider`.
 */
export async function EntriesTable({
  tableId,
  zone,
  entries,
  sort = ENTRY_DEFAULT_SORT,
  showProject = false,
  showClient = false,
  editable = false,
  empty,
  toolbarStart,
  toolbarEnd,
}: {
  tableId: string;
  /** The zone dates and times are shown in. */
  zone: Zone;
  entries: TimerEntry[];
  sort?: Sort;
  showProject?: boolean;
  showClient?: boolean;
  editable?: boolean;
  empty?: string;
  /** Left of the row above the table (headline, filters, period). */
  toolbarStart?: ReactNode;
  /** Right of that row, after the Columns menu (buttons). */
  toolbarEnd?: ReactNode;
}) {
  const t = await getTranslations("entries");
  const tag = intlTag(await getLocale());
  if (entries.length === 0) {
    return (
      <div className="space-y-4">
        <TableToolbar start={toolbarStart} end={toolbarEnd} />
        <EmptyState title={t("table.emptyTitle")} description={empty ?? t("table.emptyDefault")} />
      </div>
    );
  }

  const rows = entries.map((entry) => ({
    entry,
    date: formatDay(zone, entry.startedAt, DATE, tag),
    time: `${formatClock(zone, entry.startedAt)} – ${entry.endedAt ? formatClock(zone, entry.endedAt) : t("now")}`,
    duration: formatDuration(entry.durationMs, tag),
  }));

  return (
    <EntriesDataTable
      tableId={tableId}
      rows={rows}
      sort={sort}
      showProject={showProject}
      showClient={showClient}
      editable={editable}
      initialVisibility={await readColumnVisibility(tableId)}
      toolbarStart={toolbarStart}
      toolbarEnd={toolbarEnd}
      labels={{
        project: t("table.columns.project"),
        date: t("table.columns.date"),
        time: t("table.columns.time"),
        duration: t("table.columns.duration"),
        client: t("table.columns.client"),
        person: t("table.columns.person"),
        description: t("table.columns.description"),
        actions: t("table.columns.actions"),
        you: t("table.you"),
      }}
    />
  );
}
