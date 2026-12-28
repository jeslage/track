import { PencilSimpleIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { parseLayout, placedWidgets, WIDGET_IDS } from "@track/shared/dashboard-layout";
import { resolvePeriod } from "@track/shared/period";
import { periodParams } from "@track/shared/schemas";
import { useMemo } from "react";
import { useLocale, useTranslations } from "use-intl";
import { DashboardEditor } from "@/components/dashboard/dashboard-editor";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import type { ViewContext } from "@/components/dashboard/widget-views";
import { usePreviews, useWidgetInfos, useWidgets } from "@/components/dashboard/widgets";
import { PageHeader } from "@/components/page-header";
import { PeriodNav } from "@/components/period-nav";
import { api } from "@/lib/api";
import { linkButton } from "@/lib/link-button";
import { useSession } from "@/lib/session";

const route = getRouteApi("/app/");

/** The home page: the saved layout of widgets, or (with `?edit=1`) the editor to arrange them. */
export function DashboardPage() {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const search = route.useSearch() as Record<string, string>;
  const navigate = route.useNavigate();
  const zone = useSession().data?.zone ?? "UTC";
  const prefs = useQuery({ queryKey: ["preferences.get"], queryFn: () => api.preferences.get() });
  const parsed = periodParams.safeParse(search);
  const { range, date } = parsed.success ? parsed.data : { range: "week" as const, date: undefined };
  const period = useMemo(() => resolvePeriod(zone, range, date, new Date(), locale), [zone, range, date, locale]);
  const ctx: ViewContext = useMemo(() => ({ period, range, zone, locale }), [period, range, zone, locale]);
  const layout = useMemo(() => parseLayout(prefs.data?.dashboard ?? null), [prefs.data?.dashboard]);
  const editing = search.edit === "1";
  // Editing can place any widget, so all of them get real data then; otherwise a new one would have nothing to show.
  const widgets = useWidgets(editing ? WIDGET_IDS : placedWidgets(layout), ctx, prefs.data?.pinned ?? []);
  const previews = usePreviews(ctx);
  const infos = useWidgetInfos();
  const keep = Object.fromEntries(
    Object.entries({ range: search.range, date: search.date }).filter(([, v]) => typeof v === "string"),
  ) as Record<string, string>;

  return (
    <>
      <PageHeader title={t("title")} />
      <div className="space-y-6 p-6">
        {!prefs.data ? null : editing ? (
          <DashboardEditor
            initial={layout}
            widgets={widgets}
            previews={previews}
            infos={infos}
            exit={() => navigate({ search: keep as never })}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <PeriodNav period={period} />
              <Link to="." search={{ ...keep, edit: "1" }} className={linkButton({ variant: "outline", size: "sm" })}>
                <PencilSimpleIcon /> {t("edit.customize")}
              </Link>
            </div>
            <DashboardView layout={layout} widgets={widgets} />
          </>
        )}
      </div>
    </>
  );
}
