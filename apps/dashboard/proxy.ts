import { type NextRequest, NextResponse } from "next/server";

/**
 * With accounts (`BETTER_AUTH_SECRET`), send visitors who have no session cookie to the login page, back to where they
 * wanted to go afterwards. This is only a first gate for a quick redirect: a cookie can be expired or forged, so every
 * page, server action and route handler checks the session itself (`lib/session.ts`). It doesn't touch the auth
 * endpoints, the sync API (which has its own bearer tokens) or the login page.
 */
export function proxy(request: NextRequest) {
  if (!process.env.BETTER_AUTH_SECRET) return NextResponse.next();

  const { pathname, search } = request.nextUrl;
  if (
    pathname === "/login" ||
    pathname.startsWith("/invite/") ||
    pathname === "/forgot-password" ||
    pathname === "/reset-password" ||
    pathname.startsWith("/api/auth") ||
    pathname.startsWith("/api/v1")
  )
    return NextResponse.next();
  // The cookie is `better-auth.session_token`, with a `__Secure-` prefix over https.
  if (request.cookies.getAll().some((c) => c.name.endsWith("better-auth.session_token"))) return NextResponse.next();

  const login = new URL("/login", request.url);
  login.searchParams.set("next", pathname + search);
  return NextResponse.redirect(login);
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|favicons/).*)"] };
