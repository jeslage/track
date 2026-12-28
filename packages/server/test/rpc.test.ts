import { afterAll, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { useBunSqlite } = await import("@track/db/bun");
const core = await import("@track/core");
const {
  createServerApp,
  createSyncHandler,
  startAuthMode,
  accountsRpc,
  accountsSessionValid,
  createEventsHandler,
  tokenRpc,
} = await import("../src");
const { createWatcher } = await import("@track/shared/watcher");

useBunSqlite();
afterAll(() => core.useSyncRole({ kind: "client" }));

const BASE = "http://localhost:3556";
const PASSWORD = "correct horse battery";
const TOKEN = "0123456789abcdef0123456789abcdef";

const call = (
  app: { fetch: (r: Request) => Response | Promise<Response> },
  method: string,
  body: unknown,
  headers: Record<string, string> = {},
) =>
  app.fetch(
    new Request(`${BASE}/api/rpc/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body ?? null),
    }),
  );
// biome-ignore lint/suspicious/noExplicitAny: parsed answers, asserted field by field
const json = async (r: Response) => (await r.json()) as Record<string, any>;

test("token mode: the shared token opens /api/rpc, nothing else does", async () => {
  core.useSyncRole({ kind: "server", userId: "owner", orgId: null });
  const config = { token: TOKEN, userId: "owner", orgId: null };
  const app = createServerApp({ sync: createSyncHandler(config), rpc: tokenRpc(config) });

  expect((await call(app, "clients.tree", null)).status).toBe(401);
  expect((await call(app, "clients.tree", null, { authorization: "Bearer wrong" })).status).toBe(401);
  const ok = await call(app, "clients.tree", null, { authorization: `Bearer ${TOKEN}` });
  expect(await json(ok)).toEqual({ ok: true, data: [] });

  const made = await call(
    app,
    "projects.create",
    { name: "Via RPC", client: "", planned: "", rate: "", billable: true, properties: [], notes: "" },
    { authorization: `Bearer ${TOKEN}` },
  );
  expect((await json(made)).data).toMatchObject({ name: "Via RPC" });
  core.useSyncRole({ kind: "client" });
});

test("accounts mode: a member's cookie opens /api/rpc as that person, and only a cookie does", async () => {
  const { auth, authenticate } = startAuthMode(
    { secret: "test-secret-test-secret-test-secret-123456", baseUrl: BASE },
    [],
    {},
  );
  const app = createServerApp({
    sync: createSyncHandler(authenticate),
    auth: (r) => auth.handler(r),
    rpc: accountsRpc(auth, BASE),
  });
  await auth.api.signUpEmail({ body: { name: "Owner", email: "owner@example.com", password: PASSWORD } });
  const signIn = await app.fetch(
    new Request(`${BASE}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { origin: BASE, "content-type": "application/json" },
      body: JSON.stringify({ email: "owner@example.com", password: PASSWORD }),
    }),
  );
  const cookie = signIn.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  expect(cookie).toContain("session_token");

  expect((await call(app, "capabilities.get", null)).status).toBe(401); // nobody
  const me = await json(await call(app, "capabilities.get", null, { cookie, origin: BASE }));
  expect(me.data).toMatchObject({ canTrack: true, canCreateProject: true, canInvite: true });
  expect(me.data.userId).toEqual(expect.any(String));

  // The account shows, and display settings belong to the person: on the user, not in the shared settings table.
  const as = { cookie, origin: BASE };
  expect((await json(await call(app, "session.get", null, as))).data.account).toEqual({
    name: "Owner",
    email: "owner@example.com",
  });
  await call(app, "preferences.setTheme", { theme: "nord" }, as);
  await call(app, "preferences.setLocale", { locale: "de" }, as);
  expect((await json(await call(app, "preferences.get", null, as))).data).toMatchObject({
    theme: "nord",
    locale: "de",
  });
  expect(core.getMeta("display.theme")).toBeUndefined();
  expect(core.getMeta("display.locale")).toBeUndefined();

  // Live updates: only for a signed-in member, a read doesn't wake anybody, a write does.
  const watcher = createWatcher(() => 1);
  const live = createServerApp({
    sync: createSyncHandler(authenticate),
    auth: (r) => auth.handler(r),
    rpc: accountsRpc(auth, BASE),
    events: createEventsHandler({ allowed: accountsSessionValid(auth), watcher, heartbeatMs: 1_000_000 }),
    onWrite: () => watcher.notify(),
  });
  expect((await live.fetch(new Request(`${BASE}/api/events`))).status).toBe(401);
  const stream = await live.fetch(new Request(`${BASE}/api/events`, { headers: { cookie } }));
  expect(stream.headers.get("content-type")).toContain("text/event-stream");
  const reader = (stream.body as ReadableStream<Uint8Array>).getReader();
  // One read at a time: a read that timed out is still waiting and would swallow the next chunk.
  let pending = reader.read();
  const next = async (ms: number) => {
    const chunk = await Promise.race([pending, new Promise<null>((r) => setTimeout(() => r(null), ms))]);
    if (!chunk) return null;
    pending = reader.read();
    return chunk.done ? null : new TextDecoder().decode(chunk.value);
  };
  expect(await next(500)).toContain("event: ready");
  await call(live, "capabilities.get", null, as);
  expect(await next(150)).toBeNull(); // a read is not a change
  await call(live, "preferences.setTheme", { theme: "dracula" }, as);
  expect(await next(500)).toContain("event: change");
  await reader.cancel();

  // The team: the owner sees the people, invites someone (no mail is set up here, the link still comes back) and
  // sees the invitation.
  const list = (await json(await call(live, "members.list", null, as))).data;
  expect(list.members.map((m: { you: boolean; role: string }) => [m.you, m.role])).toEqual([[true, "owner"]]);
  const invited = (await json(await call(live, "members.invite", { email: "Bo@Example.com", role: "member" }, as)))
    .data;
  expect(invited.path).toMatch(/^\/invite\//);
  expect(invited.mail.status).toBe("off");
  const after = (await json(await call(live, "members.list", null, as))).data;
  expect(after.invitations.map((i: { email: string }) => i.email)).toEqual(["bo@example.com"]);

  // Your own account: who you are, this login as the current device, and a made-up one that is "already logged out".
  const mine = (await json(await call(live, "account.get", null, as))).data;
  expect([mine.email, mine.role, mine.mailOn]).toEqual(["owner@example.com", "owner", false]);
  const devices = (await json(await call(live, "account.devices", null, as))).data;
  expect(devices.filter((d: { current: boolean }) => d.current)).toHaveLength(1);
  const gone = await json(await call(live, "account.revokeDevice", { id: "nope" }, as));
  expect([gone.ok, gone.code]).toEqual([false, "devices.alreadyLoggedOut"]);
  const noMail = await json(await call(live, "account.emailPasswordLink", null, as));
  expect([noMail.ok, noMail.code]).toEqual([false, "account.noMail"]);

  // Another site's page can't make the browser act: a foreign Origin is refused, so is a body that isn't JSON.
  expect((await call(app, "capabilities.get", null, { cookie, origin: "https://evil.example" })).status).toBe(401);
  const form = await app.fetch(
    new Request(`${BASE}/api/rpc/capabilities.get`, {
      method: "POST",
      headers: { cookie, "content-type": "text/plain" },
      body: "{}",
    }),
  );
  expect(form.status).toBe(401);
  // A mistake in a rule answers with its code.
  const bad = await json(
    await call(app, "timer.start", { project: "Nope", description: "" }, { cookie, origin: BASE }),
  );
  expect([bad.ok, bad.code]).toEqual([false, "timer.noProject"]);
});
