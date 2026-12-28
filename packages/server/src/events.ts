import { guardStream } from "@track/shared/stream-guard";
import type { createWatcher } from "@track/shared/watcher";

/** How often an open stream is checked against its login. */
const RECHECK_MS = 30_000;
const HEARTBEAT_MS = 20_000;

export type Watcher = ReturnType<typeof createWatcher>;

/**
 * `GET /api/events`, Server-Sent Events: sends `change` whenever the database changed, either by another process
 * (`watcher` polls the database's data version) or by this one (the app tells the watcher with `notify()`), so an open
 * page refreshes what it shows. Only for someone who may hold it open: `allowed` is asked when it opens and again every
 * 30 s, and the stream is closed when the answer turns to no (signed out, login revoked, removed). A failing check
 * counts as no; the browser reconnects and the normal check answers 401, which stops it for good.
 */
export function createEventsHandler(options: {
  allowed: (headers: Headers) => Promise<boolean>;
  watcher: Watcher;
  recheckMs?: number;
  heartbeatMs?: number;
}) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== "GET") return new Response("Use GET.", { status: 405 });
    if (!(await options.allowed(request.headers).catch(() => false)))
      return new Response("Sign in first.", { status: 401 });
    const encoder = new TextEncoder();
    let cleanup = () => {};
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const send = (chunk: string) => {
          try {
            controller.enqueue(encoder.encode(chunk));
          } catch {
            cleanup(); // the stream is closed already
          }
        };
        const close = () => {
          cleanup();
          try {
            controller.close();
          } catch {}
        };
        const unsubscribe = options.watcher.subscribe(() => send("event: change\ndata: {}\n\n"));
        const heartbeat = setInterval(() => send(": ping\n\n"), options.heartbeatMs ?? HEARTBEAT_MS);
        // The headers are kept: `headers()` doesn't work in a stream that outlives its request.
        const stopGuard = guardStream(() => options.allowed(request.headers), close, options.recheckMs ?? RECHECK_MS);
        cleanup = () => {
          unsubscribe();
          stopGuard();
          clearInterval(heartbeat);
          cleanup = () => {};
        };
        request.signal.addEventListener("abort", close, { once: true });
        send("retry: 2000\nevent: ready\ndata: {}\n\n");
      },
      cancel() {
        cleanup();
      },
    });
    return new Response(stream, {
      headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform" },
    });
  };
}
