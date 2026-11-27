/**
 * The request headers to hand to Better Auth when a browser asks: the cookie only. Better Auth's bearer plugin turns an
 * `Authorization: Bearer` header into a session as well, and a device's token is for syncing, not for acting as the
 * person in the dashboard (it could otherwise run server actions, such as inviting an admin whose account would
 * outlive revoking the token). Passing only the cookie keeps the browser's login and the device's token apart.
 */
export function cookieOnlyHeaders(source: Headers): Headers {
  const headers = new Headers();
  const cookie = source.get("cookie");
  if (cookie) headers.set("cookie", cookie);
  return headers;
}
