import { entriesCsv } from "@/lib/csv";
import { getReport } from "@/lib/data";
import { translatorFor } from "@/lib/messages";
import { reportParams } from "@/lib/schemas";
import { currentSession } from "@/lib/session";
import { validationText } from "@/lib/validation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const text = (body: string, status: number) =>
  new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

/** `GET /reports/export?client=<code|all>&month=YYYY-MM` → a CSV download of that report's entries. */
export async function GET(request: Request) {
  const session = await currentSession();
  if (!session) return text("Sign in first.", 401);
  const query = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = reportParams.safeParse(query);
  if (!parsed.success) {
    const tv = (await translatorFor(session.locale))("validation");
    return text(
      parsed.error.issues.map((i) => `${i.path.join(".")}: ${validationText(tv, i.message)}`).join("\n"),
      400,
    );
  }

  const report = getReport(session.actor, parsed.data, session.reportZone);
  if (!report) return text(`Unknown client "${parsed.data.client}"`, 404);

  const who = (report.client?.slug ?? "all").replace(/[^\w-]/g, "_");
  return new Response(entriesCsv(report.entries, session.reportZone), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="track-${who}-${report.month}.csv"`,
      "cache-control": "no-store",
    },
  });
}
