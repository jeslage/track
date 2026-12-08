import type { Metadata } from "next";
import { EntriesTimeline } from "@/components/entries-timeline";
import { AddEntryButton } from "@/components/entry-actions";
import { FilterForm } from "@/components/filter-form";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { getCapabilities, getFilterOptions, getHistory } from "@/lib/data";
import { firstValues, historyParams } from "@/lib/schemas";
import { requireSession } from "@/lib/session";

// Entries change at any time and the database must not be opened at build time.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const metadata: Metadata = { title: "Time entries" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const { actor, zone } = await requireSession();
  // Invalid params fall back to "no filters, page 1" and the reason is shown above the table.
  const parsed = historyParams.safeParse(firstValues(await searchParams));
  const query = parsed.success ? parsed.data : historyParams.parse({});
  const formError = parsed.success ? null : parsed.error.issues.map((i) => i.message).join(". ");
  const { page: _page, ...filters } = query;
  const history = getHistory(actor, query, zone);

  // Keep only what's set, so pagination links stay short.
  const activeParams = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));

  return (
    <>
      <PageHeader title="Time entries" />
      <div className="space-y-8 p-6">
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">History</h2>
          {formError && <p className="text-destructive text-sm">{formError}</p>}

          {history.unknown.length > 0 && (
            <p className="text-destructive text-sm">Ignored unknown {history.unknown.join(" and ")}.</p>
          )}

          <div className="flex max-w-5xl flex-wrap items-end justify-between gap-x-4 gap-y-2">
            <FilterForm path="/entries" defaults={filters} options={getFilterOptions(actor)} />
            {getCapabilities(actor).canTrack && <AddEntryButton />}
          </div>

          <EntriesTimeline zone={zone} entries={history.rows} editable empty="No entries match." />

          <Pagination path="/entries" params={activeParams} {...history} />
        </section>
      </div>
    </>
  );
}
