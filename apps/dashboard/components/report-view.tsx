import { CaretLeft, CaretRight, DownloadSimple } from "@phosphor-icons/react/dist/ssr";
import { formatDuration } from "@track/core";
import Link from "next/link";
import { ClientBadge } from "@/components/client-badge";
import { ProjectKey } from "@/components/project-key";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { hoursMinutes } from "@/lib/csv";
import type { Report } from "@/lib/data";
import { linkButton } from "@/lib/link-button";
import type { Period } from "@/lib/period";

/** A working day for the Days column (hours / 8). */
const HOURS_PER_DAY = 8;
const days = (ms: number) => (ms / (HOURS_PER_DAY * 3_600_000)).toFixed(2);

/**
 * One month's report: month nav, CSV download, per-project summary and the timers.
 * Shared by /reports and the client page's Reports tab; `link` builds the URL for another month (`YYYY-MM`).
 */
export function ReportView({
  report,
  period,
  link,
  exportHref,
}: {
  report: Report;
  period: Period;
  link: (month: string) => string;
  exportHref: string;
}) {
  return (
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
                <TableHead className="text-right">Days</TableHead>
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
                  <TableCell className="text-right tabular-nums">{days(p.ms)}</TableCell>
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
                <TableCell className="text-right font-semibold tabular-nums">{days(report.totalMs)}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{hoursMinutes(report.totalMs)}</TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        )}
        <p className="text-muted-foreground text-xs">
          Entries belong to the month they started in and are not split at midnight or month ends, so a late entry can
          add up differently from the dashboard charts. {formatDuration(report.totalMs)} in total.
        </p>
      </section>
    </>
  );
}
