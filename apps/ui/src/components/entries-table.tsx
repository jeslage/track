import type { TimerEntry } from "@track/api/queries";
import { formatClock, formatDay, formatDuration, type Zone } from "@track/core/pure";
import { ENTRY_DEFAULT_SORT } from "@track/shared/entry-sort";
import { intlTag } from "@track/shared/locales";
import type { Sort } from "@track/shared/sort";
import type { ReactNode } from "react";
import { useLocale, useTranslations } from "use-intl";
import { TableToolbar } from "@/components/data-table/toolbar";
import { EmptyState } from "@/components/empty-state";
import { EntriesDataTable } from "@/components/entries-data-table";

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
export function EntriesTable({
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
  const t = useTranslations("entries");
  const tag = intlTag(useLocale());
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
