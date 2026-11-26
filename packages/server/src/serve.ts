#!/usr/bin/env bun
// A headless sync server: `bun packages/server/src/serve.ts`. Same API the dashboard serves, without the dashboard.
// TRACK_SERVER_TOKEN (required), TRACK_SERVER_USER, TRACK_SERVER_ORG, TRACK_DB, PORT (default 3100; 0 picks a free one).
import { claimLocalRows, useSyncRole } from "@track/core";
import { useBunSqlite } from "@track/db/bun";
import { serverConfigFromEnv } from "./config";
import { createSyncHandler } from "./handler";

const config = serverConfigFromEnv();
if (!config) {
  console.error("Set TRACK_SERVER_TOKEN (at least 16 characters). Try: openssl rand -hex 32");
  process.exit(1);
}

useBunSqlite();
useSyncRole({ kind: "server", userId: config.userId, orgId: config.orgId });
const claimed = claimLocalRows();

const port = process.env.PORT === undefined ? 3100 : Number(process.env.PORT);
const server = Bun.serve({ port, fetch: createSyncHandler(config) });
// One line a script can read to learn the address (the port may have been chosen by the system).
console.log(`listening ${server.url.origin}${claimed ? ` (numbered ${claimed} existing rows)` : ""}`);
