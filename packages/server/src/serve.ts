// A headless sync server: `bun packages/server/src/serve.ts` or `tsx packages/server/src/serve.ts` (Node). Same API the dashboard serves, without the dashboard.
//   TRACK_SERVER_TOKEN (+ TRACK_SERVER_USER, TRACK_SERVER_ORG): one shared secret, one user.
//   BETTER_AUTH_SECRET + BETTER_AUTH_URL: accounts (the auth endpoints are served too, at /api/auth).
//   The built web app (apps/ui/dist-web, or TRACK_WEB_DIR) is served too, with its sign-in pages; TRACK_WEB=0 serves the API alone.
// Both: TRACK_DB, PORT (default 3100; 0 picks a free one).
import { claimLocalRows, useSyncRole } from "@track/core";
import { getDataVersion } from "@track/db";
import { useAvailableSqlite } from "@track/db/auto";
import { createWatcher } from "@track/shared/watcher";
import { createServerApp } from "./app";
import { startAuthMode } from "./auth-mode";
import { serverModeFromEnv } from "./config";
import { createEventsHandler } from "./events";
import { createSyncHandler } from "./handler";
import { resetPasswordSender } from "./reset-mail";
import { accountsRpc, accountsSessionValid, tokenRpc } from "./rpc";
import { createWebHandler } from "./web";
import { createWebConfigHandler } from "./web-config";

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

await useAvailableSqlite();
let app: ReturnType<typeof createServerApp>;
let note = "";
if (mode.mode === "token") {
  useSyncRole({ kind: "server", userId: mode.config.userId, orgId: mode.config.orgId });
  const claimed = claimLocalRows();
  app = createServerApp({ sync: createSyncHandler(mode.config), rpc: tokenRpc(mode.config) });
  note = claimed ? ` (numbered ${claimed} existing rows)` : "";
} else {
  const interval = process.env.TRACK_DEVICE_INTERVAL as `${number}s` | undefined; // a test knob; the default is 5s
  // Open pages hear about changes made by another process (the CLI on this machine) and by this one (a device syncing).
  const watcher = createWatcher(getDataVersion);
  const { auth, authenticate, setupCode } = startAuthMode(mode.config, mode.formerUsers, {
    deviceInterval: interval,
    sendResetPassword: resetPasswordSender(),
  });
  app = createServerApp({
    sync: createSyncHandler(authenticate),
    auth: (request) => auth.handler(request),
    rpc: accountsRpc(auth, mode.config.baseUrl),
    events: createEventsHandler({ allowed: accountsSessionValid(auth), watcher }),
    onWrite: () => watcher.notify(),
    config: createWebConfigHandler({
      setupCode,
      canReset: resetPasswordSender() !== undefined,
      title: process.env.TRACK_SIDEBAR_TITLE,
    }),
    web: process.env.TRACK_WEB === "0" ? undefined : createWebHandler(),
  });
  note = " (accounts)";
}

const port = process.env.PORT === undefined ? 3100 : Number(process.env.PORT);
let origin: string;
if (typeof (globalThis as { Bun?: unknown }).Bun !== "undefined") {
  origin = (globalThis as unknown as { Bun: { serve(o: object): { url: URL } } }).Bun.serve({
    port,
    fetch: app.fetch,
  }).url.origin;
} else {
  const { serve } = await import("@hono/node-server");
  origin = await new Promise<string>((resolve) => {
    const server = serve({ port, fetch: app.fetch }, (info) => resolve(`http://localhost:${info.port}`));
    server.on("error", (e) => {
      console.error((e as Error).message);
      process.exit(1);
    });
  });
}
// One line a script can read to learn the address (the port may have been chosen by the system).
console.log(`listening ${origin}${note}`);
