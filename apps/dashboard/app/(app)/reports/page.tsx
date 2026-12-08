import { dayKey } from "@track/core/pure";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { ReportForm } from "@/components/report-form";
import { parseReportSort, ReportView } from "@/components/report-view";
import { getFilterOptions, getReport } from "@/lib/data";
import { resolvePeriod } from "@/lib/period";
import { firstValues, reportParams } from "@/lib/schemas";
import { requireSession } from "@/lib/session";
import { validationText } from "@/lib/validation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reports");
  return { title: t("title") };
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const t = await getTranslations("reports");
  const { actor, reportZone } = await requireSession();
  const tv = await getTranslations("validation");
  const raw = firstValues(await searchParams);
  const defaults = { client: "all", month: dayKey(reportZone, new Date()).slice(0, 7) };

  // No params: the default report. Bad params: the default report plus the reason.
  const parsed = reportParams.safeParse(raw);
  const supplied = Object.keys(raw).length > 0;
  const query = parsed.success ? parsed.data : defaults;
  const errors = !parsed.success && supplied ? parsed.error.issues.map((i) => validationText(tv, i.message)) : [];

  const options = getFilterOptions(actor);
  const report = getReport(actor, query, reportZone);
  if (!report) errors.push(t("unknownClient", { client: query.client }));

  const period = resolvePeriod(reportZone, "month", `${query.month}-01`, new Date(), await getLocale());
  const link = (month: string) => `/reports?${new URLSearchParams({ client: query.client, month })}`;
  const exportHref = `/reports/export?${new URLSearchParams(query)}`;

  return (
    <>
      <PageHeader title={t("title")} />
      <div className="space-y-6 p-6">
        {errors.length > 0 && <p className="text-destructive text-sm">{errors.join(". ")}</p>}

        {report && (
          <ReportView
            report={report}
            period={period}
            link={link}
            exportHref={exportHref}
            sort={parseReportSort(raw)}
            filter={<ReportForm defaults={query} clients={options.clients} />}
          />
        )}
      </div>
    </>
  );
}
