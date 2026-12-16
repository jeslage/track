import { PencilSimpleIcon } from "@phosphor-icons/react/dist/ssr";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { DashboardEditor } from "@/components/dashboard/dashboard-editor";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { renderPreviews, renderWidgets, widgetInfos } from "@/components/dashboard/widgets";
import { PageHeader } from "@/components/page-header";
import { PeriodNav } from "@/components/period-nav";
import { parseLayout, placedWidgets, WIDGET_IDS } from "@/lib/dashboard-layout";
import { linkButton } from "@/lib/link-button";
import { resolvePeriod } from "@/lib/period";
import { firstValues, periodParams } from "@/lib/schemas";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard");
  return { title: t("title") };
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const t = await getTranslations("dashboard");
  const session = await requireSession();
  // Bad params fall back to the current week instead of failing.
  const params = firstValues(await searchParams);
  const parsed = periodParams.safeParse(params);
  const { range, date } = parsed.success ? parsed.data : { range: "week" as const, date: undefined };
  const period = resolvePeriod(session.zone, range, date, new Date(), session.locale);
  const layout = parseLayout(session.dashboard);
  // Editing can place any widget, so all of them get real data then; otherwise a new one would have nothing to show.
  const editing = params.edit === "1";
  const widgets = await renderWidgets(editing ? WIDGET_IDS : placedWidgets(layout), {
    actor: session.actor,
    pinned: session.pinned,
    period,
    range,
    zone: session.zone,
    locale: session.locale,
  });

  // Arranging the dashboard is its own mode, in the URL like the rest of the page's state. Only the period is kept.
  const keep = new URLSearchParams(
    Object.entries({ range: params.range, date: params.date }).flatMap(([k, v]) =>
      typeof v === "string" ? [[k, v]] : [],
    ),
  );
  const exitHref = keep.size ? `/?${keep}` : "/";
  const editHref = `/?${new URLSearchParams([...keep, ["edit", "1"]])}`;

  return (
    <>
      <PageHeader title={t("title")} />
      <div className="space-y-6 p-6">
        {editing ? (
          <DashboardEditor
            initial={layout}
            widgets={widgets}
            previews={await renderPreviews({ period, range, zone: session.zone, locale: session.locale })}
            infos={await widgetInfos(WIDGET_IDS)}
            exitHref={exitHref}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <PeriodNav period={period} />
              <Link href={editHref} className={linkButton({ variant: "outline", size: "sm" })}>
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
