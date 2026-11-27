#!/usr/bin/env bun
// A headless sync server: `bun packages/server/src/serve.ts`. Same API the dashboard serves, without the dashboard.
//   TRACK_SERVER_TOKEN (+ TRACK_SERVER_USER, TRACK_SERVER_ORG): one shared secret, one user.
//   BETTER_AUTH_SECRET + BETTER_AUTH_URL: accounts (the auth endpoints are served too, at /api/auth). There is no
//   page to approve a device login or to sign up in a browser; do that with the endpoints, or use the dashboard.
// Both: TRACK_DB, PORT (default 3100; 0 picks a free one).
import { claimLocalRows, useSyncRole } from "@track/core";
import { useBunSqlite } from "@track/db/bun";
import { startAuthMode } from "./auth-mode";
import { serverModeFromEnv } from "./config";
import { createSyncHandler } from "./handler";

let mode: ReturnType<typeof serverModeFromEnv>;
try {
  mode = serverModeFromEnv();
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}
if (mode.mode === "local") {
  console.error("Set TRACK_SERVER_TOKEN (one shared secret) or BETTER_AUTH_SECRET and BETTER_AUTH_URL (accounts).");
  process.exit(1);
}

useBunSqlite();
let fetch: (request: Request) => Response | Promise<Response>;
let note = "";
if (mode.mode === "token") {
  useSyncRole({ kind: "server", userId: mode.config.userId, orgId: mode.config.orgId });
  const claimed = claimLocalRows();
  fetch = createSyncHandler(mode.config);
  note = claimed ? ` (numbered ${claimed} existing rows)` : "";
} else {
  const interval = process.env.TRACK_DEVICE_INTERVAL as `${number}s` | undefined; // a test knob; the default is 5s
  const { auth, authenticate } = startAuthMode(mode.config, mode.formerUsers, { deviceInterval: interval });
  const sync = createSyncHandler(authenticate);
  fetch = (request) => (new URL(request.url).pathname.startsWith("/api/auth") ? auth.handler(request) : sync(request));
  note = " (accounts)";
}

const port = process.env.PORT === undefined ? 3100 : Number(process.env.PORT);
const server = Bun.serve({ port, fetch });
// One line a script can read to learn the address (the port may have been chosen by the system).
console.log(`listening ${server.url.origin}${note}`);
