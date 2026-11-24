import { clock, formatDuration } from "@track/core";
import { Elapsed } from "@/components/elapsed";
import { PageHeader } from "@/components/page-header";
import { PingDot } from "@/components/ping-dot";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getRunningTimers, getTimerHistory } from "@/lib/data";

// Timers change at any time and the database must not be opened at build time.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const DATE: Intl.DateTimeFormatOptions = { weekday: "short", day: "2-digit", month: "short", year: "numeric" };

export default function Page() {
  const timers = getRunningTimers();
  const history = getTimerHistory();
  return (
    <>
      <PageHeader title="Timers" />
      <div className="space-y-8 p-6">
        {timers.length === 0 ? (
          <p className="text-muted-foreground text-sm">No timer running.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {timers.map((t) => (
              <Card key={t.id} className="border-red-500/40 bg-red-500/5 ring-1 ring-red-500/20">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <PingDot />
                    {t.key} {t.project}
                    {t.forgotten && <Badge variant="destructive">forgotten?</Badge>}
                  </CardTitle>
                  <CardDescription>
                    {[t.client, t.description].filter(Boolean).join(" · ") || "No description"}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex items-baseline justify-between">
                  <span className="text-3xl font-semibold">
                    <Elapsed startedAt={t.startedAt} />
                  </span>
                  <span className="text-muted-foreground text-sm">
                    since {new Date(t.startedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">History</h2>
          {history.length === 0 ? (
            <p className="text-muted-foreground text-sm">No timers yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Time</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Tags</TableHead>
                  <TableHead className="text-right">Duration</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell>{new Date(e.startedAt).toLocaleDateString("en-GB", DATE)}</TableCell>
                    <TableCell className="tabular-nums">
                      {clock(e.startedAt)} – {e.endedAt ? clock(e.endedAt) : "now"}
                    </TableCell>
                    <TableCell>
                      <span className="font-mono">{e.key}</span> {e.project}
                    </TableCell>
                    <TableCell className="max-w-xs truncate">{e.description ?? "–"}</TableCell>
                    <TableCell className="space-x-1">
                      {e.tags.map((tag) => (
                        <Badge key={tag} variant="outline">
                          {tag}
                        </Badge>
                      ))}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {e.running && <PingDot className="mr-2 inline-flex" />}
                      {formatDuration(e.durationMs)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>
      </div>
    </>
  );
}
