import { Hono } from "hono";

type Fetch = (request: Request) => Response | Promise<Response>;

/**
 * The server as a Hono app: Better Auth under `/api/auth` (accounts mode only), TrackApi under `/api/rpc` and the sync API
 * for everything else.
 * Hono only routes; the handlers keep their `Request -> Response` shape, so the same app runs on Node and Bun.
 */
export function createServerApp(handlers: { sync: Fetch; auth?: Fetch; rpc?: Fetch }) {
  const app = new Hono();
  if (handlers.auth) {
    const auth = handlers.auth;
    app.all("/api/auth/*", (c) => auth(c.req.raw));
  }
  if (handlers.rpc) {
    const rpc = handlers.rpc;
    app.all("/api/rpc/*", (c) => rpc(c.req.raw));
  }
  app.all("*", (c) => handlers.sync(c.req.raw));
  return app;
}
