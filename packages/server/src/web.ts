import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

/**
 * What the page may load. Scripts only from this site (no inline script), styles may be inline (Tailwind and the
 * components set a few), data comes from this site only, and nothing may frame the page.
 */
export const WEB_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const SECURITY = {
  "content-security-policy": WEB_CSP,
  // The reset link carries a token in its address: never send it on as a referrer.
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
} as const;

/** Where `apps/ui` builds to (`bun run --cwd apps/ui build:web`); `TRACK_WEB_DIR` overrides it. */
// The path is put together at run time on purpose: written as a literal `new URL("../../../apps/ui/dist-web", ...)`, Next's
// bundler (the dashboard imports this package) tries to resolve it as a module and fails the build when the SPA isn't built.
export const defaultWebDir = () =>
  process.env.TRACK_WEB_DIR ?? fileURLToPath(new URL(["../../..", "apps/ui", "dist-web"].join("/"), import.meta.url));

/**
 * Serves the built SPA: files as they are (hashed assets cached for good), and `index.html` for every other path, so a
 * link such as `/invite/<id>` or `/reset-password?token=...` opens the app, which routes it itself. `/api/*` is never
 * answered here. Only GET and HEAD.
 */
export function createWebHandler(dir: string = defaultWebDir()) {
  const root = resolve(dir);
  const send = async (file: string, request: Request, cache: string) => {
    const body = await readFile(file);
    const headers: Record<string, string> = {
      ...SECURITY,
      "content-type": TYPES[extname(file).toLowerCase()] ?? "application/octet-stream",
      "cache-control": cache,
    };
    return new Response(request.method === "HEAD" ? null : body, { headers });
  };
  const isFile = async (file: string) => (await stat(file).catch(() => null))?.isFile() ?? false;

  return async (request: Request): Promise<Response> => {
    if (request.method !== "GET" && request.method !== "HEAD")
      return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
    let path: string;
    try {
      path = decodeURIComponent(new URL(request.url).pathname);
    } catch {
      return new Response("Bad request", { status: 400 });
    }
    if (path.includes("\0")) return new Response("Bad request", { status: 400 });
    if (path.startsWith("/api/")) return new Response("Not found", { status: 404 });

    const file = normalize(join(root, path));
    if (file !== root && !file.startsWith(root + sep)) return new Response("Not found", { status: 404 });

    // A path with an extension is an asset: missing means 404 (a broken script must not come back as HTML).
    if (path !== "/" && extname(path)) {
      if (!(await isFile(file))) return new Response("Not found", { status: 404, headers: SECURITY });
      const hashed = path.startsWith("/assets/");
      return send(file, request, hashed ? "public, max-age=31536000, immutable" : "no-cache");
    }
    const index = join(root, "index.html");
    if (!(await isFile(index))) return new Response("The web app is not built.", { status: 503 });
    return send(index, request, "no-cache");
  };
}
