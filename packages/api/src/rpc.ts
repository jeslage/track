import type { Ctx } from "./context";
import { invoke, isMethod } from "./invoke";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/**
 * `POST /api/rpc/<method>` with the input as the JSON body, answered with the envelope `{ ok: true, data }` or
 * `{ ok: false, message, code?, params?, fieldErrors? }`. HTTP status is for the transport only: 401 without a person,
 * 404 for an unknown method, 405 for another verb, 400 for a body that is not JSON; rule and validation failures are 200
 * with `ok: false`, so a client has one place to look.
 * `resolve` says who asks (the session on the server); undefined means nobody.
 */
export function createRpcHandler(resolve: (request: Request) => Ctx | undefined | Promise<Ctx | undefined>) {
  return async (request: Request): Promise<Response> => {
    const name = new URL(request.url).pathname.split("/api/rpc/")[1];
    if (!name || !isMethod(name)) return json({ ok: false, message: "No such method." }, 404);
    if (request.method !== "POST") return json({ ok: false, message: "Use POST." }, 405);
    const ctx = await resolve(request);
    if (!ctx) return json({ ok: false, message: "Sign in first." }, 401);
    let body: unknown;
    try {
      const text = await request.text();
      body = text ? JSON.parse(text) : undefined;
    } catch {
      return json({ ok: false, message: "The body is not JSON." }, 400);
    }
    return json(await invoke(name, body, ctx));
  };
}
