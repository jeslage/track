import { useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { historyParams } from "@track/shared/schemas";
import { validationText } from "@track/shared/validation";
import { useMemo } from "react";
import { useTranslations } from "use-intl";
import { EntriesDailySummary } from "@/components/entries-daily-summary";
import { EntriesTimeline } from "@/components/entries-timeline";
import { AddEntryButton } from "@/components/entry-actions";
import { FilterForm } from "@/components/filter-form";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { ViewToggle } from "@/components/view-toggle";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

const route = getRouteApi("/entries");

/** The URL's filters, or the defaults (and the reason) when they are invalid, like the Next page does. */
export function parseHistorySearch(raw: Record<string, unknown>) {
  const parsed = historyParams.safeParse(raw);
  return parsed.success
    ? { query: parsed.data, issues: [] as string[] }
    : { query: historyParams.parse({}), issues: parsed.error.issues.map((i) => i.message) };
}
/** The route keeps the query as plain strings (see `parseSearch`); the page reads it with the shared schema. */
export const validateEntriesSearch = (raw: Record<string, unknown>): Record<string, string> =>
  Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, String(v)]));

export function EntriesPage() {
  const t = useTranslations("entries.page");
  const tn = useTranslations("nav");
  const tv = useTranslations("validation");
  const navigate = route.useNavigate();
  const search = route.useSearch();
  const { query, issues } = useMemo(() => parseHistorySearch(search), [search]);
  const zone = useSession().data?.zone ?? "UTC";
  // One object per URL: the filter form resets itself whenever its defaults change.
  const { filters, view } = useMemo(() => {
    const { page: _page, view, ...filters } = query;
    return { filters, view };
  }, [query]);

  const history = useQuery({ queryKey: ["entries.history", query], queryFn: () => api.entries.history(query) });
  const options = useQuery({ queryKey: ["filters.options"], queryFn: () => api.filters.options() });
  const caps = useQuery({ queryKey: ["capabilities.get"], queryFn: () => api.capabilities.get() });

  // Keep only what's set, so the URL stays short.
  const active: Record<string, string> = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
  if (view !== "timeline") active.view = view;
  const go = (search: Record<string, string>) => navigate({ search });
  const rows = history.data?.rows ?? [];

  return (
    <>
      <PageHeader title={t("title")} />
      <div className="space-y-8 p-6">
        <section className="space-y-4">
          <h2 className="sr-only">{tn("entries")}</h2>
          {issues.length > 0 && (
            <p className="text-destructive text-sm">{issues.map((m) => validationText(tv, m)).join(". ")}</p>
          )}
          {history.data && history.data.unknown.length > 0 && (
            <p className="text-destructive text-sm">
              {t("ignoredUnknown", { items: history.data.unknown.join(", ") })}
            </p>
          )}
          {options.data && (
            <FilterForm
              defaults={filters}
              options={options.data}
              onApply={(f) => go({ ...f, ...(view !== "timeline" ? { view } : {}) })}
              actions={caps.data?.canTrack && <AddEntryButton size="default" />}
            >
              <ViewToggle
                value={view}
                onChange={(v) =>
                  go({
                    ...Object.fromEntries(Object.entries(active).filter(([k]) => k !== "view")),
                    ...(v !== "timeline" ? { view: v } : {}),
                  })
                }
              />
            </FilterForm>
          )}
          {history.data &&
            (view === "daily" ? (
              <EntriesDailySummary zone={zone} entries={rows} empty={t("noMatch")} />
            ) : (
              <EntriesTimeline zone={zone} entries={rows} editable empty={t("noMatch")} />
            ))}
          {history.data && <Pagination params={active} {...history.data} />}
        </section>
      </div>
    </>
  );
}
