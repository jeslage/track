import "server-only";
import { useSyncRole as registerSyncRole, requireExplicitActors } from "@track/core";
import { useBunSqlite as registerBunSqlite } from "@track/db/bun";
import { serverModeFromEnv } from "@track/server";

// Register the SQLite driver before any core query runs. Import this first in server files that use @track/core.
registerBunSqlite();

/**
 * How this dashboard runs, from the environment (a bad combination stops it at startup):
 * - local (nothing set): open, everything acts as the local user.
 * - token (`TRACK_SERVER_TOKEN`): also a sync server, every write is numbered so devices can pull it. The pages stay
 *   open (there is no login in this mode): keep them private.
 * - auth (`BETTER_AUTH_SECRET` + `BETTER_AUTH_URL`): accounts. Nothing works without signing in, and every action has to
 *   say who acts. The accounts and the owner's role are set up on first use (lib/auth-mode.ts), so that merely
 *   importing this file never opens the database.
 */
export const serverMode = serverModeFromEnv();
if (serverMode.mode === "token")
  registerSyncRole({ kind: "server", userId: serverMode.config.userId, orgId: serverMode.config.orgId });
if (serverMode.mode === "auth") requireExplicitActors();
