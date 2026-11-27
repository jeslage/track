import { afterAll, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { useBunSqlite } = await import("@track/db/bun");
const { entries, getDb, projects } = await import("@track/db");
const core = await import("@track/core");
const { PROTOCOL_HEADER, PROTOCOL_VERSION } = await import("@track/sync");
const { eq } = await import("drizzle-orm");
const { createSyncHandler, startAuthMode } = await import("../src");

useBunSqlite();
afterAll(() => core.useSyncRole({ kind: "client" }));

const BASE = "http://localhost:3555";
const PASSWORD = "correct horse battery";
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);

// A server that ran in token mode before: entries of its one user ("owner"), and one of nobody.
core.useSyncRole({ kind: "server", userId: "owner", orgId: null });
const project = core.createProject({ name: "Legacy project" });
const legacy = core.addEntry({ projectId: project.id, startedAt: hoursAgo(5), endedAt: hoursAgo(4) });
const orphan = core.addEntry({ projectId: project.id, startedAt: hoursAgo(3), endedAt: hoursAgo(2) });
getDb().update(entries).set({ userId: null }).where(eq(entries.id, orphan.id)).run();
const rowOf = (id: string) => getDb().select().from(entries).where(eq(entries.id, id)).get();

const { auth, authenticate } = startAuthMode(
  { secret: "test-secret-test-secret-test-secret-123456", baseUrl: BASE },
  [null, "owner"],
  {
    deviceInterval: "1s",
  },
);
const handle = createSyncHandler(authenticate);

const api = (path: string, headers: Record<string, string> = {}) =>
  handle(
    new Request(`http://localhost${path}`, { headers: { [PROTOCOL_HEADER]: String(PROTOCOL_VERSION), ...headers } }),
  );
const authCall = (path: string, init: { json?: unknown; headers?: Record<string, string> } = {}) =>
  auth.handler(
    new Request(`${BASE}/api/auth${path}`, {
      method: init.json === undefined ? "GET" : "POST",
      headers: { origin: BASE, "content-type": "application/json", ...(init.headers ?? {}) },
      body: init.json === undefined ? undefined : JSON.stringify(init.json),
    }),
  );
// biome-ignore lint/suspicious/noExplicitAny: parsed answers, asserted field by field
const json = async (r: Response) => (await r.json()) as Record<string, any>;

let ownerCookie = "";
let bearer = "";

test("before an owner exists nobody gets into the sync API, and the server has no user to write as", async () => {
  expect((await api("/api/v1/me")).status).toBe(401);
  expect((await api("/api/v1/me", { authorization: "Bearer anything" })).status).toBe(401);
  expect(core.syncRole()).toEqual({ kind: "server", userId: null, orgId: null });
});

test("the first account becomes the owner and takes over what the server had", async () => {
  const before = [rowOf(legacy.id), rowOf(orphan.id)].map((e) => e?.serverSeq as number);
  const { user } = await auth.api.signUpEmail({
    body: { name: "Owner", email: "owner@example.com", password: PASSWORD },
  });

  expect(core.syncRole()).toEqual({ kind: "server", userId: user.id, orgId: expect.any(String) });
  const after = [rowOf(legacy.id), rowOf(orphan.id)];
  expect(after.map((e) => e?.userId)).toEqual([user.id, user.id]); // "owner" and nobody both became this account
  for (const [i, e] of after.entries()) expect(e?.serverSeq as number).toBeGreaterThan(before[i]); // devices pull them again
  // everything the server had before it had an organization joins it
  const orgId = (core.syncRole() as { orgId: string }).orgId;
  expect(after.map((e) => e?.orgId)).toEqual([orgId, orgId]);
  expect(
    getDb()
      .select()
      .from(projects)
      .all()
      .map((p) => p.orgId),
  ).toEqual([orgId]);
});

test("the CLI logs in through the device flow and its bearer token opens the sync API", async () => {
  const signIn = await authCall("/sign-in/email", { json: { email: "owner@example.com", password: PASSWORD } });
  ownerCookie = signIn.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

  const code = await json(await authCall("/device/code", { json: { client_id: "track-cli" } }));
  await authCall(`/device?user_code=${code.user_code}`, { headers: { cookie: ownerCookie } });
  await authCall("/device/approve", { json: { userCode: code.user_code }, headers: { cookie: ownerCookie } });
  await Bun.sleep(1100);
  const token = await json(
    await authCall("/device/token", {
      json: {
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        device_code: code.device_code,
        client_id: "track-cli",
      },
    }),
  );
  bearer = token.access_token;

  const me = await json(await api("/api/v1/me", { authorization: `Bearer ${bearer}` }));
  expect([me.label, typeof me.orgId]).toEqual(["owner@example.com", "string"]); // the owner's organization
  expect(me.userId).not.toBe("owner");

  const pulled = await json(await api("/api/v1/sync/pull?since=0", { authorization: `Bearer ${bearer}` }));
  const ids = pulled.changes.map((c: { row: { id: string } }) => c.row.id);
  expect(ids).toContain(legacy.id);
  expect(ids).toContain(orphan.id); // adopted entries reach the owner's devices
  expect(ids).toContain(project.id);
});

test("a browser login (a cookie) is not enough for the sync API: only a bearer token is", async () => {
  expect((await api("/api/v1/me", { cookie: ownerCookie })).status).toBe(401);
  expect((await api("/api/v1/me", { cookie: ownerCookie, authorization: "Bearer not-a-token" })).status).toBe(401);
});

test("revoking the device ends its access at once", async () => {
  const sessions = await auth.api.listSessions({ headers: new Headers({ cookie: ownerCookie }) });
  const device = sessions.find((s) => s.token && bearer.startsWith(s.token));
  expect(device).toBeDefined();
  await auth.api.revokeSession({
    body: { token: device?.token as string },
    headers: new Headers({ cookie: ownerCookie }),
  });
  expect((await api("/api/v1/me", { authorization: `Bearer ${bearer}` })).status).toBe(401);
});
