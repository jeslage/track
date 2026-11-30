import { onDbChange } from "@/lib/db-watch";
import { currentSession, sessionStillValid } from "@/lib/session";
import { guardStream } from "@/lib/stream-guard";

/** How often an open stream is checked against its login. */
const RECHECK_MS = 30_000;

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Server-Sent Events: sends `change` whenever the database is modified by another process. */
export async function GET(request: Request) {
  if (!(await currentSession())) return new Response("Sign in first.", { status: 401 });
  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup(); // stream already closed
        }
      };
      const unsubscribe = onDbChange(() => send("event: change\ndata: {}\n\n"));
      const heartbeat = setInterval(() => send(": ping\n\n"), 20_000);
      // Ending the stream when its login ends (signed out, device revoked, member removed). The browser then
      // reconnects, and the normal check at the top answers 401, which stops it for good.
      const stopGuard = guardStream(
        () => sessionStillValid(request.headers),
        () => {
          cleanup();
          try {
            controller.close();
          } catch {}
        },
        RECHECK_MS,
      );
      cleanup = () => {
        unsubscribe();
        stopGuard();
        clearInterval(heartbeat);
        cleanup = () => {};
      };
      request.signal.addEventListener(
        "abort",
        () => {
          cleanup();
          try {
            controller.close();
          } catch {}
        },
        { once: true },
      );
      send("retry: 2000\nevent: ready\ndata: {}\n\n");
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
