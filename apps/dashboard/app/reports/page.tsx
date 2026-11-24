import { CaretLeft, CaretRight, DownloadSimple } from "@phosphor-icons/react/dist/ssr";
import { formatDuration } from "@track/core";
import Link from "next/link";
import { ClientBadge } from "@/components/client-badge";
import { EntriesTable } from "@/components/entries-table";
import { PageHeader } from "@/components/page-header";
import { ProjectKey } from "@/components/project-key";
import { ReportForm } from "@/components/report-form";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, parseDate } from "@/lib/buckets";
import { hoursMinutes } from "@/lib/csv";
import { getFilterOptions, getReport } from "@/lib/data";
import { linkButton } from "@/lib/link-button";
import { resolvePeriod } from "@/lib/period";
import { firstValues, reportParams } from "@/lib/schemas";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const raw = firstValues(await searchParams);
  const defaults = { client: "all", month: formatDate(new Date()).slice(0, 7) };

  // No params: the default report. Bad params: the default report plus the reason.
  const parsed = reportParams.safeParse(raw);
  const supplied = Object.keys(raw).length > 0;
  const query = parsed.success ? parsed.data : defaults;
  const errors = !parsed.success && supplied ? parsed.error.issues.map((i) => i.message) : [];

  const options = getFilterOptions();
  const report = getReport(query);
  if (!report) errors.push(`Unknown client "${query.client}"`);

  const period = resolvePeriod("month", parseDate(`${query.month}-01`));
  const link = (month: string) => `/reports?${new URLSearchParams({ client: query.client, month })}`;
  const exportHref = `/reports/export?${new URLSearchParams(query)}`;

  return (
    <>
      <PageHeader title="Reports" />
      <div className="space-y-6 p-6">
        <ReportForm defaults={query} clients={options.clients} />
        {errors.length > 0 && <p className="text-destructive text-sm">{errors.join(". ")}</p>}

        {report && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={link(period.prev.slice(0, 7))}
                aria-label="Previous month"
                className={linkButton({ variant: "outline", size: "icon-sm" })}
              >
                <CaretLeft />
              </Link>
              <span className="min-w-44 text-center font-medium">
                {report.client?.name ?? "All clients"} · {period.label}
              </span>
              {period.next ? (
                <Link
                  href={link(period.next.slice(0, 7))}
                  aria-label="Next month"
                  className={linkButton({
                    variant: "outline",
                    size: "icon-sm",
                  })}
                >
                  <CaretRight />
                </Link>
              ) : (
                <Button variant="outline" size="icon-sm" disabled aria-label="Next month">
                  <CaretRight />
                </Button>
              )}
              <a href={exportHref} download className={linkButton(undefined, "ml-auto")}>
                <DownloadSimple /> Download CSV
              </a>
            </div>

            <section className="space-y-3">
              <h2 className="text-lg font-semibold">Summary</h2>
              {report.projects.length === 0 ? (
                <p className="text-muted-foreground text-sm">Nothing tracked in {period.label}.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Project</TableHead>
                      {!report.client && <TableHead>Client</TableHead>}
                      <TableHead className="text-right">Entries</TableHead>
                      <TableHead className="text-right">Hours</TableHead>
                      <TableHead className="text-right">h:mm</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.projects.map((p) => (
                      <TableRow key={p.key}>
                        <TableCell>
                          <Link href={`/projects/${p.key}`} className="group inline-flex items-center gap-2">
                            <ProjectKey value={p.key} color={p.color} />
                            <span className="underline-offset-4 group-hover:underline">{p.name}</span>
                          </Link>
                        </TableCell>
                        {!report.client && (
                          <TableCell>
                            {p.client ? (
                              <ClientBadge
                                name={p.client}
                                color={p.color}
                                href={p.clientSlug && `/clients/${p.clientSlug}`}
                              />
                            ) : (
                              "–"
                            )}
                          </TableCell>
                        )}
                        <TableCell className="text-right tabular-nums">{p.entries}</TableCell>
                        <TableCell className="text-right tabular-nums">{(p.ms / 3_600_000).toFixed(2)}</TableCell>
                        <TableCell className="text-right tabular-nums">{hoursMinutes(p.ms)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell className="font-semibold">Total</TableCell>
                      {!report.client && <TableCell />}
                      <TableCell className="text-right tabular-nums">{report.entries.length}</TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {(report.totalMs / 3_600_000).toFixed(2)}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {hoursMinutes(report.totalMs)}
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              )}
              <p className="text-muted-foreground text-xs">
                Entries belong to the month they started in and are not split at midnight or month ends, so a late entry
                can add up differently from the dashboard charts. {formatDuration(report.totalMs)} in total.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-semibold">Timers</h2>
              <EntriesTable entries={report.entries} showProject />
            </section>
          </>
        )}
      </div>
    </>
  );
}
