import "@/lib/db";
import { claimLocalRows } from "@track/core";
import { createSyncHandler, serverConfigFromEnv } from "@track/server";
import { notifyDbChange } from "@/lib/db-watch";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// The team sync API (see docs/plans/team-sync.md), served by the same process as the dashboard. All the logic is in
// @track/server; this only mounts it when TRACK_SERVER_TOKEN is set.
const key = Symbol.for("track.syncHandler");
const g = globalThis as unknown as Record<symbol, ((request: Request) => Promise<Response>) | undefined>;

function handler() {
  if (g[key]) return g[key];
  const config = serverConfigFromEnv();
  if (!config) return undefined;
  claimLocalRows(); // numbers rows this database had before it became a server (a no-op afterwards)
  g[key] = createSyncHandler(config, { onChange: notifyDbChange });
  return g[key];
}

async function handle(request: Request) {
  const sync = handler();
  if (!sync)
    return Response.json(
      { error: "This dashboard is not a sync server. Set TRACK_SERVER_TOKEN to turn it on.", code: "not_found" },
      { status: 404 },
    );
  return sync(request);
}

export const GET = handle;
export const POST = handle;
