import "server-only";
import { useSyncRole as registerSyncRole } from "@track/core";
import { useBunSqlite as registerBunSqlite } from "@track/db/bun";
import { serverConfigFromEnv } from "@track/server";

// Register the SQLite driver before any core query runs. Import this first in server files that use @track/core.
registerBunSqlite();

// With TRACK_SERVER_TOKEN set this dashboard is also a sync server: every write, including the ones made through
// the dashboard itself, is numbered so devices can pull it. (Existing rows are numbered on the first sync request,
// see app/api/v1, so that merely importing this file never opens the database.)
const server = serverConfigFromEnv();
if (server) registerSyncRole({ kind: "server", userId: server.userId, orgId: server.orgId });
