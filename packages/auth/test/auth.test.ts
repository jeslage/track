import { afterAll, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { useBunSqlite } = await import("@track/db/bun");
const { getDb, session } = await import("@track/db");
const { eq } = await import("drizzle-orm");
const { createAuth, ownerId, userCount } = await import("../src");

useBunSqlite();
getDb(); // creates and migrates the file

const BASE = "http://localhost:3777";
const created: string[] = [];
const auth = createAuth({
  secret: "test-secret-test-secret-test-secret-123456",
  baseUrl: BASE,
  deviceInterval: "1s", // the real default is 5s
  ipHeader: "x-test-ip",
  onOwnerCreated: (id) => {
    created.push(id);
  },
});

const PASSWORD = "correct horse battery";
const call = (path: string, init: { method?: string; json?: unknown; headers?: Record<string, string> } = {}) =>
  auth.handler(
    new Request(`${BASE}/api/auth${path}`, {
      method: init.method ?? (init.json === undefined ? "GET" : "POST"),
      headers: { origin: BASE, "content-type": "application/json", "x-test-ip": "10.0.0.1", ...(init.headers ?? {}) },
      body: init.json === undefined ? undefined : JSON.stringify(init.json),
    }),
  );
const grant = (device_code: string) => ({
  grant_type: "urn:ietf:params:oauth:grant-type:device_code",
  device_code,
  client_id: "track-cli",
});
const bearerOf = (token: string) => new Headers({ authorization: `Bearer ${token}` });
// biome-ignore lint/suspicious/noExplicitAny: parsed answers, asserted field by field
const json = async (r: Response) => (await r.json()) as Record<string, any>;

afterAll(() => undefined);

test("the first account is the owner, and nobody can register after that", async () => {
  expect([userCount(), ownerId()]).toEqual([0, undefined]);
  const first = await auth.api.signUpEmail({ body: { name: "Owner", email: "owner@example.com", password: PASSWORD } });
  expect(first.user.email).toBe("owner@example.com");
  expect(created).toEqual([first.user.id]); // adoption of the server's existing data hangs off this
  expect([userCount(), ownerId()]).toEqual([1, first.user.id]);

  await expect(
    auth.api.signUpEmail({ body: { name: "Two", email: "two@example.com", password: PASSWORD } }),
  ).rejects.toThrow("Sign-up is closed");
  const overHttp = await call("/sign-up/email", {
    json: { name: "Three", email: "three@example.com", password: PASSWORD },
  });
  expect(overHttp.status).toBe(403);
  expect(userCount()).toBe(1);
  expect(created).toHaveLength(1); // the refused ones didn't count as owners
});

async function signIn() {
  const r = await call("/sign-in/email", { json: { email: "owner@example.com", password: PASSWORD } });
  expect(r.status).toBe(200);
  return r.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
}

test("the CLI's device flow: ask for a code, the owner approves it in the browser, the CLI gets a bearer token", async () => {
  const cookie = await signIn();
  const code = await json(
    await call("/device/code", {
      json: { client_id: "track-cli" },
      headers: { "user-agent": "track/0.1.0 (test-host)" },
    }),
  );
  expect(code.user_code).toBeTruthy();
  expect(code.verification_uri).toBe(`${BASE}/device`);

  const pending = await json(await call("/device/token", { json: grant(code.device_code) }));
  expect(pending.error).toBe("authorization_pending");

  // approving needs a signed-in browser, and the code has to be claimed (opened) first
  expect((await call("/device/approve", { json: { userCode: code.user_code } })).status).toBe(401);
  expect((await call(`/device?user_code=${code.user_code}`, { headers: { cookie } })).status).toBe(200);
  expect((await call("/device/approve", { json: { userCode: code.user_code }, headers: { cookie } })).status).toBe(200);

  await Bun.sleep(1100); // the polling interval
  const token = await json(
    await call("/device/token", {
      json: grant(code.device_code),
      headers: { "user-agent": "track/0.1.0 (test-host)" },
    }),
  );
  expect(token.token_type).toBe("Bearer");
  expect(token.expires_in).toBeGreaterThan(170 * 86_400); // about 180 days: a CLI stays logged in

  const who = await auth.api.getSession({ headers: bearerOf(token.access_token) });
  expect(who?.user.email).toBe("owner@example.com");

  // the device shows up with its machine, and revoking it ends the login at once
  const listed = await auth.api.listSessions({ headers: new Headers({ cookie }) });
  const device = listed.find((s) => s.userAgent?.includes("test-host"));
  expect(device).toBeDefined();
  await auth.api.revokeSession({ body: { token: device?.token as string }, headers: new Headers({ cookie }) });
  expect(await auth.api.getSession({ headers: bearerOf(token.access_token) })).toBeNull();
});

test("a denied code gives the CLI no token", async () => {
  const cookie = await signIn();
  const code = await json(await call("/device/code", { json: { client_id: "track-cli" } }));
  await call(`/device?user_code=${code.user_code}`, { headers: { cookie } });
  expect((await call("/device/deny", { json: { userCode: code.user_code }, headers: { cookie } })).status).toBe(200);
  await Bun.sleep(1100);
  expect((await json(await call("/device/token", { json: grant(code.device_code) }))).error).toBe("access_denied");
});

test("signing out with the bearer token ends that device's login", async () => {
  const cookie = await signIn();
  const code = await json(await call("/device/code", { json: { client_id: "track-cli" } }));
  await call(`/device?user_code=${code.user_code}`, { headers: { cookie } });
  await call("/device/approve", { json: { userCode: code.user_code }, headers: { cookie } });
  await Bun.sleep(1100);
  const { access_token } = await json(await call("/device/token", { json: grant(code.device_code) }));
  expect(
    (await call("/sign-out", { method: "POST", json: {}, headers: { authorization: `Bearer ${access_token}` } }))
      .status,
  ).toBe(200);
  expect(await auth.api.getSession({ headers: bearerOf(access_token) })).toBeNull();
});

test("a wrong token or no token is no session", async () => {
  expect(await auth.api.getSession({ headers: bearerOf("not-a-token") })).toBeNull();
  expect(await auth.api.getSession({ headers: new Headers() })).toBeNull();
});

test("repeated bad passwords are slowed down by a rate limit, per client address", async () => {
  const bad = (ip: string) =>
    call("/sign-in/email", {
      json: { email: "owner@example.com", password: "wrong-password-xx" },
      headers: { "x-test-ip": ip },
    });
  const statuses: number[] = [];
  for (let i = 0; i < 8; i++) statuses.push((await bad("9.9.9.9")).status);
  expect(statuses.slice(0, 5).every((s) => s === 401)).toBe(true);
  expect(statuses.slice(5).every((s) => s === 429)).toBe(true);
  expect((await bad("8.8.8.8")).status).toBe(401); // another address is not affected
  // and the right password from the blocked address is blocked too, so guessing can't succeed by persistence
  const blocked = await call("/sign-in/email", {
    json: { email: "owner@example.com", password: PASSWORD },
    headers: { "x-test-ip": "9.9.9.9" },
  });
  expect(blocked.status).toBe(429);
});

test("sessions live in the track database, one row per login", () => {
  const rows = getDb()
    .select()
    .from(session)
    .where(eq(session.userId, ownerId() as string))
    .all();
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.every((r) => r.expiresAt.getTime() > Date.now())).toBe(true);
});
