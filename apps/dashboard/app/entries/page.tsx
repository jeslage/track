import { EntriesTable } from "@/components/entries-table";
import { AddEntryButton } from "@/components/entry-actions";
import { FilterForm } from "@/components/filter-form";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { getFilterOptions, getHistory } from "@/lib/data";
import { firstValues, historyParams } from "@/lib/schemas";

// Timers change at any time and the database must not be opened at build time.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  // Invalid params fall back to "no filters, page 1" and the reason is shown above the table.
  const parsed = historyParams.safeParse(firstValues(await searchParams));
  const query = parsed.success ? parsed.data : historyParams.parse({});
  const formError = parsed.success ? null : parsed.error.issues.map((i) => i.message).join(". ");
  const { page: _page, ...filters } = query;
  const history = getHistory(query);

  // Keep only what's set, so pagination links stay short.
  const activeParams = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));

  return (
    <>
      <PageHeader title="Timers" />
      <div className="space-y-8 p-6">
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg font-semibold">History</h2>
            <AddEntryButton />
          </div>
          <FilterForm path="/timers" defaults={filters} options={getFilterOptions()} />
          {formError && <p className="text-destructive text-sm">{formError}</p>}

          {history.unknown.length > 0 && (
            <p className="text-destructive text-sm">Ignored unknown {history.unknown.join(" and ")}.</p>
          )}

          <EntriesTable entries={history.rows} showProject showClient editable empty="No timers match." />

          <Pagination path="/timers" params={activeParams} {...history} />
        </section>
      </div>
    </>
  );
}
