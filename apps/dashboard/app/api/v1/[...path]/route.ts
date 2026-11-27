import "@/lib/db";
import { claimLocalRows } from "@track/core";
import { createSyncHandler, tokenAuthenticator } from "@track/server";
import { authMode } from "@/lib/auth-mode";
import { serverMode } from "@/lib/db";
import { notifyDbChange } from "@/lib/db-watch";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// The team sync API (see docs/plans/team-sync.md), served by the same process as the dashboard. All the logic is in
// @track/server; this mounts it with the right way of telling who is calling: the shared token (TRACK_SERVER_TOKEN) or
// a device's login (accounts). Not at all when neither is set.
const key = Symbol.for("track.syncHandler");
const g = globalThis as unknown as Record<symbol, ((request: Request) => Promise<Response>) | undefined>;

function handler() {
  if (g[key]) return g[key];
  if (serverMode.mode === "token") {
    claimLocalRows(); // numbers rows this database had before it became a server (a no-op afterwards)
    g[key] = createSyncHandler(tokenAuthenticator(serverMode.config), { onChange: notifyDbChange });
  } else if (serverMode.mode === "auth") {
    g[key] = createSyncHandler(authMode().authenticate, { onChange: notifyDbChange });
  }
  return g[key];
}

async function handle(request: Request) {
  const sync = handler();
  if (!sync)
    return Response.json(
      {
        error: "This dashboard is not a sync server. Set TRACK_SERVER_TOKEN or BETTER_AUTH_SECRET to turn it on.",
        code: "not_found",
      },
      { status: 404 },
    );
  return sync(request);
}

export const GET = handle;
export const POST = handle;
