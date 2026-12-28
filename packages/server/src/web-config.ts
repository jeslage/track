import { userCount } from "@track/auth";

/**
 * `GET /api/web/config`: what the sign-in page needs before anyone is signed in. It says the same as the login page
 * has always shown (is there an owner yet, does the first account need the code from the log, can a reset be mailed)
 * and nothing about the server's people or data.
 */
export function createWebConfigHandler(options: { setupCode?: string; canReset: boolean }) {
  return (request: Request): Response => {
    if (request.method !== "GET") return new Response("Use GET.", { status: 405 });
    const first = userCount() === 0;
    return Response.json(
      {
        mode: first ? "setup" : "signin",
        needsSetupCode: first && options.setupCode !== undefined,
        canReset: options.canReset,
      },
      { headers: { "cache-control": "no-store" } },
    );
  };
}
