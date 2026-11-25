import { clock, formatDuration } from "@track/core";
import { EmptyState } from "@/components/empty-state";
import { EntriesDataTable } from "@/components/entries-data-table";
import { readColumnVisibility } from "@/lib/column-visibility";
import type { TimerEntry } from "@/lib/data";
import { ENTRY_DEFAULT_SORT } from "@/lib/entry-sort";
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
  entries,
  sort = ENTRY_DEFAULT_SORT,
  showProject = false,
  showClient = false,
  editable = false,
  empty = "Nothing has been tracked yet.",
}: {
  tableId: string;
  entries: TimerEntry[];
  sort?: Sort;
  showProject?: boolean;
  showClient?: boolean;
  editable?: boolean;
  empty?: string;
}) {
  if (entries.length === 0) {
    return <EmptyState title="No entries" description={empty} />;
  }

  const rows = entries.map((entry) => ({
    entry,
    date: new Date(entry.startedAt).toLocaleDateString("en-GB", DATE),
    time: `${clock(entry.startedAt)} – ${entry.endedAt ? clock(entry.endedAt) : "now"}`,
    duration: formatDuration(entry.durationMs),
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
    />
  );
}
