import Link from "next/link";
import { Elapsed } from "@/components/elapsed";
import { EntriesTable } from "@/components/entries-table";
import { AddEntryButton } from "@/components/entry-actions";
import { FilterForm } from "@/components/filter-form";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { PingDot } from "@/components/ping-dot";
import { ProjectKey } from "@/components/project-key";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { getFilterOptions, getHistory, getRunningTimers } from "@/lib/data";
import { firstValues, historyParams } from "@/lib/schemas";

// Timers change at any time and the database must not be opened at build time.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const timers = getRunningTimers();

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
        {timers.length === 0 ? null : (
          <div className="space-y-4">
            {timers.map((t) => (
              <Card key={t.id} className="border-red-500/40 bg-red-500/5 ring-1 ring-red-500/20">
                <CardContent className="flex items-center justify-between gap-6">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <PingDot />
                      <Link href={`/projects/${t.key}`} className="group inline-flex items-center gap-2">
                        <ProjectKey value={t.key} color={t.clientColor} />
                        <span className="font-medium underline-offset-4 group-hover:underline">{t.project}</span>
                      </Link>
                      {t.forgotten && <Badge variant="destructive">forgotten?</Badge>}
                    </div>
                    <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
                      <span>{t.description ?? "No description"}</span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-3xl font-semibold tabular-nums">
                      <Elapsed startedAt={t.startedAt} />
                    </div>
                    <div className="text-muted-foreground text-sm">
                      since{" "}
                      {new Date(t.startedAt).toLocaleTimeString("en-GB", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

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

          <EntriesTable entries={history.rows} showProject editable empty="No timers match." />

          <Pagination path="/timers" params={activeParams} {...history} />
        </section>
      </div>
    </>
  );
}
