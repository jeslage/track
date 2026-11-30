/**
 * Which address a request came from, for rate limiting, when a reverse proxy sits in front.
 *
 * `x-forwarded-for` is a list: each proxy appends the address it saw the request come from. Whatever stands before
 * the proxies' own entries was sent by the client and can say anything, so taking the first entry (Better Auth's
 * choice) lets anyone pick their own rate-limit bucket. With N trusted proxies the last N entries are theirs, and the
 * client's address is the one the outermost proxy appended: the Nth from the right.
 */
export function clientIp(headers: Headers, header: string, proxies: number): string | undefined {
  const raw = headers.get(header);
  if (!raw) return undefined;
  const entries = raw
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean);
  // Fewer entries than proxies means the request didn't come through them all: believe nobody.
  if (proxies > entries.length) return undefined;
  return entries[entries.length - proxies];
}

/** The header the rest of the server reads the resolved address from. Anything a client sends under it is dropped. */
export const CLIENT_IP_HEADER = "x-track-client-ip";

/** A copy of the request that carries the resolved client address (or none) in `CLIENT_IP_HEADER`. */
export function withClientIp(request: Request, header: string, proxies: number): Request {
  const headers = new Headers(request.headers);
  headers.delete(CLIENT_IP_HEADER);
  const ip = clientIp(request.headers, header, proxies);
  if (ip) headers.set(CLIENT_IP_HEADER, ip);
  // Built from its parts: `new Request(request, { headers })` keeps the original headers when the new ones are empty.
  return new Request(request.url, {
    method: request.method,
    headers,
    body: request.body,
    redirect: request.redirect,
    signal: request.signal,
    // a body that is streamed from another request has to say so
    ...(request.body ? { duplex: "half" } : {}),
  } as RequestInit);
}
