import { isMethod, isWrite } from "@track/api/invoke";
import { Hono } from "hono";

type Fetch = (request: Request) => Response | Promise<Response>;

/**
 * The server as a Hono app: Better Auth under `/api/auth` (accounts mode only), TrackApi under `/api/rpc` and the sync API
 * for everything else. With `web`, the SPA is served for every page outside `/api`.
 * Hono only routes; the handlers keep their `Request -> Response` shape, so the same app runs on Node and Bun.
 */
export function createServerApp(handlers: {
  sync: Fetch;
  auth?: Fetch;
  rpc?: Fetch;
  web?: Fetch;
  config?: Fetch;
  events?: Fetch;
  onWrite?: () => void;
}) {
  const app = new Hono();
  if (handlers.onWrite) {
    // This process wrote (a command through /api/rpc, a device's push): its own database never shows that as a change,
    // so whoever listens is told directly. Reads over /api/rpc are POSTs too and must not count.
    const onWrite = handlers.onWrite;
    app.use("*", async (c, next) => {
      await next();
      if (c.req.method !== "POST" || c.res.status >= 400) return;
      const path = new URL(c.req.url).pathname;
      const rpc = /^\/api\/rpc\/([^/]+)$/.exec(path)?.[1];
      if (rpc ? isMethod(rpc) && isWrite(rpc) : path === "/api/v1/sync/push" || path === "/api/v1/sync/catalog")
        onWrite();
    });
  }
  if (handlers.events) {
    const events = handlers.events;
    app.get("/api/events", (c) => events(c.req.raw));
  }
  if (handlers.auth) {
    const auth = handlers.auth;
    app.all("/api/auth/*", (c) => auth(c.req.raw));
  }
  if (handlers.rpc) {
    const rpc = handlers.rpc;
    app.all("/api/rpc/*", (c) => rpc(c.req.raw));
  }
  if (handlers.config) {
    const config = handlers.config;
    app.all("/api/web/*", (c) => config(c.req.raw));
  }
  if (handlers.web) {
    // The pages: everything outside /api, so the sync API keeps its own answers (401s, 404s) under /api/v1.
    const web = handlers.web;
    app.on(["GET", "HEAD"], "*", (c, next) =>
      new URL(c.req.url).pathname.startsWith("/api/") ? next() : web(c.req.raw),
    );
  }
  app.all("*", (c) => handlers.sync(c.req.raw));
  return app;
}
