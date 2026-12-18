import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { EntriesDailySummary } from "@/components/entries-daily-summary";
import { EntriesTimeline } from "@/components/entries-timeline";
import { AddEntryButton } from "@/components/entry-actions";
import { FilterForm } from "@/components/filter-form";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { ViewToggle } from "@/components/view-toggle";
import { getCapabilities, getFilterOptions, getHistory } from "@/lib/data";
import { firstValues, historyParams } from "@/lib/schemas";
import { requireSession } from "@/lib/session";
import { validationText } from "@/lib/validation";

// Entries change at any time and the database must not be opened at build time.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("entries.page");
  return { title: t("title") };
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const t = await getTranslations("entries.page");
  const tn = await getTranslations("nav");
  const tv = await getTranslations("validation");
  const locale = await getLocale();
  const { actor, zone } = await requireSession();
  // Invalid params fall back to "no filters, page 1" and the reason is shown above the table.
  const parsed = historyParams.safeParse(firstValues(await searchParams));
  const query = parsed.success ? parsed.data : historyParams.parse({});
  const formError = parsed.success ? null : parsed.error.issues.map((i) => validationText(tv, i.message)).join(". ");
  const { page: _page, view, ...filters } = query;
  const history = getHistory(actor, query, zone);

  // Keep only what's set, so pagination links stay short.
  const activeParams: Record<string, string> = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
  if (view !== "timeline") activeParams.view = view;
  const viewHref = (v: "timeline" | "daily") => {
    const qs = new URLSearchParams(Object.entries(activeParams).filter(([k]) => k !== "view"));
    if (v !== "timeline") qs.set("view", v);
    const s = qs.toString();
    return s ? `/entries?${s}` : "/entries";
  };

  return (
    <>
      <PageHeader title={t("title")} />
      <div className="space-y-8 p-6">
        <section className="space-y-4">
          <h2 className="sr-only">{tn("entries")}</h2>
          {formError && <p className="text-destructive text-sm">{formError}</p>}

          {history.unknown.length > 0 && (
            <p className="text-destructive text-sm">
              {t("ignoredUnknown", {
                items: new Intl.ListFormat(locale, { type: "conjunction" }).format(history.unknown),
              })}
            </p>
          )}

          <FilterForm
            path="/entries"
            defaults={filters}
            options={getFilterOptions(actor)}
            actions={getCapabilities(actor).canTrack && <AddEntryButton size="default" />}
          >
            <ViewToggle value={view} hrefs={{ timeline: viewHref("timeline"), daily: viewHref("daily") }} />
          </FilterForm>

          {view === "daily" ? (
            <EntriesDailySummary zone={zone} entries={history.rows} empty={t("noMatch")} />
          ) : (
            <EntriesTimeline zone={zone} entries={history.rows} editable empty={t("noMatch")} />
          )}

          <Pagination path="/entries" params={activeParams} {...history} />
        </section>
      </div>
    </>
  );
}
