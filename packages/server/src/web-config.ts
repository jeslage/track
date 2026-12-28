import { pendingInvitation, userCount } from "@track/auth";

/**
 * `GET /api/web/config`: what the sign-in page needs before anyone is signed in. It says the same as the login page
 * has always shown (is there an owner yet, does the first account need the code from the log, can a reset be mailed)
 * and nothing about the server's people or data.
 *
 * `GET /api/web/invitation/<id>`: the invitation behind a link, as far as the join page may say (the email it is for and
 * the role, never who invited). The id is the secret; an unknown, used or expired one is a plain 404.
 */
export function createWebConfigHandler(options: { setupCode?: string; canReset: boolean; title?: string }) {
  return (request: Request): Response => {
    if (request.method !== "GET") return new Response("Use GET.", { status: 405 });
    const path = new URL(request.url).pathname;
    const invitation = /^\/api\/web\/invitation\/([^/]+)$/.exec(path)?.[1];
    if (invitation) {
      const found = pendingInvitation(decodeURIComponent(invitation));
      if (!found) return Response.json({ message: "This invitation doesn't work." }, { status: 404 });
      return Response.json(
        { email: found.email, role: found.role ?? "member" },
        { headers: { "cache-control": "no-store" } },
      );
    }
    if (path !== "/api/web/config") return new Response("Not found", { status: 404 });
    const first = userCount() === 0;
    return Response.json(
      {
        mode: first ? "setup" : "signin",
        needsSetupCode: first && options.setupCode !== undefined,
        canReset: options.canReset,
        title: options.title?.trim() || "track",
      },
      { headers: { "cache-control": "no-store" } },
    );
  };
}
