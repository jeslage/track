import { afterAll, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "track-client-ip-"));
process.env.TRACK_DB = join(dir, "track.db");
const { useBunSqlite } = await import("@track/db/bun");
const { clientIp, createAuth, withClientIp, CLIENT_IP_HEADER } = await import("../src");
useBunSqlite();
afterAll(() => {
  delete process.env.TRACK_DB;
});

const h = (xff?: string) => new Headers(xff === undefined ? {} : { "x-forwarded-for": xff });

test("the client's address is the Nth from the right, never what the client wrote", () => {
  // one proxy: it appended the address it saw; what stands before that was sent by the client
  expect(clientIp(h("203.0.113.9"), "x-forwarded-for", 1)).toBe("203.0.113.9");
  expect(clientIp(h("6.6.6.6, 203.0.113.9"), "x-forwarded-for", 1)).toBe("203.0.113.9");
  expect(clientIp(h("1.1.1.1, 2.2.2.2, 203.0.113.9"), "x-forwarded-for", 1)).toBe("203.0.113.9");
  // two proxies (e.g. a CDN and Traefik): the CDN appended the client, Traefik appended the CDN
  expect(clientIp(h("6.6.6.6, 203.0.113.9, 10.0.0.2"), "x-forwarded-for", 2)).toBe("203.0.113.9");
  // fewer entries than proxies: it didn't come through them all, so nobody is believed
  expect(clientIp(h("203.0.113.9"), "x-forwarded-for", 2)).toBeUndefined();
  expect(clientIp(h(), "x-forwarded-for", 1)).toBeUndefined();
  expect(clientIp(h(" , "), "x-forwarded-for", 1)).toBeUndefined();
});

test("a request gets the resolved address in our header, and whatever the client sent there is dropped", async () => {
  const request = new Request("http://x.test/api/auth/ok", {
    headers: { "x-forwarded-for": "6.6.6.6, 203.0.113.9", [CLIENT_IP_HEADER]: "9.9.9.9" },
  });
  expect(withClientIp(request, "x-forwarded-for", 1).headers.get(CLIENT_IP_HEADER)).toBe("203.0.113.9");
  const direct = new Request("http://x.test/api/auth/ok", { headers: { [CLIENT_IP_HEADER]: "9.9.9.9" } });
  expect(withClientIp(direct, "x-forwarded-for", 1).headers.has(CLIENT_IP_HEADER)).toBe(false);
});

const BASE = "http://track.test";
const attempt = (auth: ReturnType<typeof createAuth>, xff: string) =>
  auth.handler(
    new Request(`${BASE}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE, "x-forwarded-for": xff },
      body: JSON.stringify({ email: "nobody@example.com", password: "whatever password" }),
    }),
  );

test("behind one proxy, changing the first x-forwarded-for entry doesn't escape the rate limit", async () => {
  const auth = createAuth({ secret: "test-secret-test-secret-test-secret-123456", baseUrl: BASE, trustedProxies: 1 });
  // the sign-in limit is 5 a minute per address: the same real address (appended by the proxy) with a new fake each time
  const statuses: number[] = [];
  for (let i = 0; i < 8; i++) statuses.push((await attempt(auth, `10.1.1.${i}, 203.0.113.50`)).status);
  expect(statuses.slice(0, 5).every((s) => s !== 429)).toBe(true);
  expect(statuses.slice(5)).toEqual([429, 429, 429]);
  // another real address has its own bucket
  expect((await attempt(auth, "10.1.1.1, 203.0.113.51")).status).not.toBe(429);
});

test("with the plain header setting (no proxy count) the first entry is still what Better Auth believes", async () => {
  expect(() =>
    createAuth({ secret: "test-secret-test-secret-test-secret-123456", baseUrl: BASE, trustedProxies: -1 }),
  ).toThrow();
});
