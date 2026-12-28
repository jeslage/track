import { useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { dayKey } from "@track/core/pure";
import { resolvePeriod } from "@track/shared/period";
import { reportParams } from "@track/shared/schemas";
import { validationText } from "@track/shared/validation";
import { useMemo } from "react";
import { useLocale, useTranslations } from "use-intl";
import { PageHeader } from "@/components/page-header";
import { ReportForm } from "@/components/report-form";
import { parseReportSort, ReportView } from "@/components/report-view";
import { api } from "@/lib/api";
import { downloadText } from "@/lib/download";
import { useSession } from "@/lib/session";
import { useErrorToast } from "@/lib/use-notify";

const route = getRouteApi("/app/reports");

export function ReportsPage() {
  const t = useTranslations("reports");
  const tv = useTranslations("validation");
  const locale = useLocale();
  const raw = route.useSearch();
  const session = useSession().data;
  const failed = useErrorToast();
  const zone = session?.zone ?? "UTC";

  // No params: the default report. Bad params: the default report plus the reason.
  const { query, errors } = useMemo(() => {
    const defaults = { client: "all", month: dayKey(zone, new Date()).slice(0, 7) };
    const parsed = reportParams.safeParse(raw);
    return {
      query: parsed.success ? parsed.data : defaults,
      errors:
        !parsed.success && Object.keys(raw).length > 0
          ? parsed.error.issues.map((i) => validationText(tv, i.message))
          : [],
    };
  }, [raw, zone, tv]);

  const options = useQuery({ queryKey: ["filters.options"], queryFn: () => api.filters.options() });
  const report = useQuery({ queryKey: ["report.get", query], queryFn: () => api.report.get(query) });
  const period = resolvePeriod(zone, "month", `${query.month}-01`, new Date(), locale);
  const shown = report.data === null ? [...errors, t("unknownClient", { client: query.client })] : errors;

  async function download() {
    try {
      const file = await api.report.csv(query);
      if (file) downloadText(file.filename, file.csv);
    } catch (e) {
      failed(e);
    }
  }

  return (
    <>
      <PageHeader title={t("title")} />
      <div className="space-y-6 p-6">
        {shown.length > 0 && <p className="text-destructive text-sm">{shown.join(". ")}</p>}
        {report.data && options.data && (
          <ReportView
            report={report.data}
            period={period}
            link={(month) => ({ client: query.client, month })}
            onDownload={download}
            hoursPerDay={session?.hoursPerDay ?? 8}
            sort={parseReportSort(raw)}
            filter={<ReportForm defaults={query} clients={options.data.clients} />}
          />
        )}
      </div>
    </>
  );
}
