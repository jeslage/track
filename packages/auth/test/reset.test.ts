import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { useBunSqlite } = await import("@track/db/bun");
const { deviceCode, getDb, session, user, verification } = await import("@track/db");
const { eq, like } = await import("drizzle-orm");
const org = await import("../src");

useBunSqlite();
getDb();

const BASE = "http://localhost:3780";
const PASSWORD = "correct horse battery";
const NEW_PASSWORD = "a brand new passphrase";
const sent: { to: string; name: string; url: string }[] = [];
const auth = org.createAuth({
  secret: "test-secret-test-secret-test-secret-123456",
  baseUrl: BASE,
  ipHeader: "x-test-ip",
  onOwnerCreated: (id) => void org.ensureOrganization(id),
  sendResetPassword: async (mail) => void sent.push(mail),
});

let ip = 0;
/** A request to the auth endpoints; each call comes from its own address so the rate limit doesn't interfere. */
const call = (path: string, init: { json?: unknown; headers?: Record<string, string>; ip?: string } = {}) =>
  auth.handler(
    new Request(path.startsWith("http") ? path : `${BASE}/api/auth${path}`, {
      method: init.json === undefined ? "GET" : "POST",
      headers: {
        origin: BASE,
        "content-type": "application/json",
        "x-test-ip": init.ip ?? `10.1.${Math.floor(++ip / 250)}.${ip % 250}`,
        ...(init.headers ?? {}),
      },
      body: init.json === undefined ? undefined : JSON.stringify(init.json),
      redirect: "manual",
    }),
  );
const ask = (email: string, headers: Record<string, string> = {}) =>
  call("/request-password-reset", { json: { email, redirectTo: "/reset-password" }, headers });
// biome-ignore lint/suspicious/noExplicitAny: parsed answers, asserted field by field
const json = async (r: Response) => (await r.json()) as Record<string, any>;
const signIn = (email: string, password: string) => call("/sign-in/email", { json: { email, password } });

const owner = (await auth.api.signUpEmail({ body: { name: "Olivia", email: "owner@example.com", password: PASSWORD } }))
  .user;
const ownerActor = org.actorFor(owner.id) as import("@track/core").Actor;
const member = async (email: string, name: string) => {
  const invitation = org.createInvitation({ email, role: "member" }, ownerActor);
  return (
    await auth.api.signUpEmail({
      body: { name, email, password: PASSWORD },
      headers: new Headers({ [org.INVITATION_HEADER]: invitation.id }),
    })
  ).user;
};
const ann = await member("ann@example.com", "Ann");
const wait = () => new Promise((r) => setTimeout(r, 20)); // the mail is sent after the answer

/** Follows the link of the mail the way a browser does: the server checks the token and redirects to the page. */
async function openLink(url: string): Promise<string> {
  const response = await call(url);
  expect(response.status).toBe(302);
  return response.headers.get("location") as string;
}
const tokenOf = (location: string) => new URL(location, BASE).searchParams.get("token") as string;
const clearThrottle = () =>
  getDb()
    .update(verification)
    .set({ createdAt: new Date(Date.now() - 10 * 60_000) })
    .run();

test("forgot password: the mail's link opens the reset page, the new password works and the old one doesn't", async () => {
  sent.length = 0;
  const answer = await ask("ann@example.com");
  expect(answer.status).toBe(200);
  expect((await json(answer)).status).toBe(true);
  await wait();
  expect(sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ to: "ann@example.com", name: "Ann" });
  expect(sent[0]?.url).toContain("/api/auth/reset-password/");

  const location = await openLink(sent[0]?.url as string);
  expect(new URL(location, BASE).pathname).toBe("/reset-password");
  const token = tokenOf(location);
  const row = getDb()
    .select()
    .from(verification)
    .where(eq(verification.identifier, `reset-password:${token}`))
    .get();
  const minutes = ((row?.expiresAt.getTime() ?? 0) - Date.now()) / 60_000;
  expect(minutes).toBeGreaterThan(58); // the link lasts an hour
  expect(minutes).toBeLessThan(61);
  expect(token.length).toBeGreaterThan(10);

  const reset = await call("/reset-password", { json: { newPassword: NEW_PASSWORD, token } });
  expect(reset.status).toBe(200);
  expect((await signIn("ann@example.com", NEW_PASSWORD)).status).toBe(200);
  expect((await signIn("ann@example.com", PASSWORD)).status).not.toBe(200);
});

test("the answer is the same for an address without an account, and no mail is sent", async () => {
  sent.length = 0;
  clearThrottle();
  const known = await ask("ann@example.com");
  const unknown = await ask("nobody@example.com");
  await wait();
  expect([known.status, unknown.status]).toEqual([200, 200]);
  expect((await json(known)).status).toBe((await json(unknown)).status);
  expect(sent.map((m) => m.to)).toEqual(["ann@example.com"]);
});

test("a link works once", async () => {
  sent.length = 0;
  clearThrottle();
  await ask("ann@example.com");
  await wait();
  const token = tokenOf(await openLink(sent[0]?.url as string));
  expect((await call("/reset-password", { json: { newPassword: "first new passphrase", token } })).status).toBe(200);
  const again = await call("/reset-password", { json: { newPassword: "second new passphrase", token } });
  expect(again.status).toBe(400);
  expect((await signIn("ann@example.com", "second new passphrase")).status).not.toBe(200);
  expect((await signIn("ann@example.com", "first new passphrase")).status).toBe(200);
});

test("an expired or made-up link fails, and a too short password is refused", async () => {
  sent.length = 0;
  clearThrottle();
  await ask("ann@example.com");
  await wait();
  const token = tokenOf(await openLink(sent[0]?.url as string));
  expect((await call("/reset-password", { json: { newPassword: "short", token } })).status).toBe(400);

  getDb()
    .update(verification)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(verification.identifier, `reset-password:${token}`))
    .run();
  expect((await call("/reset-password", { json: { newPassword: "a long enough passphrase", token } })).status).toBe(
    400,
  );
  expect(
    (await call("/reset-password", { json: { newPassword: "a long enough passphrase", token: "nope" } })).status,
  ).toBe(400);
  // an expired link also redirects with an error instead of a token
  const location = await openLink(sent[0]?.url as string);
  expect(location).toContain("error=INVALID_TOKEN");
});

test("a reset ends every login of that person, browsers and devices, and nobody else's", async () => {
  clearThrottle();
  const browser = await signIn("ann@example.com", "first new passphrase");
  const token = browser.headers.get("set-auth-token") as string;
  expect(token).toBeTruthy(); // a bearer token, like a CLI device has
  await signIn("owner@example.com", PASSWORD);
  const ownersSessions = () => getDb().select().from(session).where(eq(session.userId, owner.id)).all().length;
  const before = ownersSessions();
  expect(getDb().select().from(session).where(eq(session.userId, ann.id)).all().length).toBeGreaterThan(0);

  sent.length = 0;
  await ask("ann@example.com");
  await wait();
  const resetToken = tokenOf(await openLink(sent[0]?.url as string));
  expect(
    (await call("/reset-password", { json: { newPassword: "after the reset 1", token: resetToken } })).status,
  ).toBe(200);

  expect(getDb().select().from(session).where(eq(session.userId, ann.id)).all()).toEqual([]);
  expect(await auth.api.getSession({ headers: new Headers({ authorization: `Bearer ${token}` }) })).toBeNull();
  expect(ownersSessions()).toBe(before);
});

test("one mail every two minutes per person, however often they ask", async () => {
  sent.length = 0;
  clearThrottle();
  for (let i = 0; i < 3; i++) expect((await ask("ann@example.com")).status).toBe(200);
  await wait();
  expect(sent.length).toBe(1);
  clearThrottle();
  await ask("ann@example.com");
  await wait();
  expect(sent.length).toBe(2);
  // somebody else is not held up by it
  await ask("owner@example.com");
  await wait();
  expect(sent.map((m) => m.to)).toEqual(["ann@example.com", "ann@example.com", "owner@example.com"]);
});

test("a device's token can't ask for a reset, and the requests are rate limited", async () => {
  const device = (await signIn("owner@example.com", PASSWORD)).headers.get("set-auth-token") as string;
  const viaDevice = await ask("owner@example.com", { authorization: `Bearer ${device}` });
  expect(viaDevice.status).toBe(403);

  clearThrottle();
  const from = "10.9.9.9";
  const statuses: number[] = [];
  for (let i = 0; i < 22; i++)
    statuses.push((await call("/request-password-reset", { json: { email: "x@example.com" }, ip: from })).status);
  expect(statuses.slice(0, 20).every((status) => status === 200)).toBe(true);
  expect(statuses.slice(20)).toEqual([429, 429]);
});

test("a removed member has no account to reset", async () => {
  const gone = await member("gone@example.com", "Gone");
  org.removeMember(gone.id, ownerActor);
  sent.length = 0;
  expect((await ask("gone@example.com")).status).toBe(200);
  await wait();
  expect(sent).toEqual([]);
  expect(getDb().select().from(user).where(eq(user.email, "gone@example.com")).all()).toEqual([]);
});

test("without a mail function the reset is off, and asking leaves nothing behind", async () => {
  const off = org.createAuth({
    secret: "test-secret-test-secret-test-secret-123456",
    baseUrl: BASE,
    ipHeader: "x-test-ip",
  });
  const tokens = () =>
    getDb().select().from(verification).where(like(verification.identifier, "reset-password:%")).all().length;
  const before = tokens();
  const answer = await off.handler(
    new Request(`${BASE}/api/auth/request-password-reset`, {
      method: "POST",
      headers: { origin: BASE, "content-type": "application/json", "x-test-ip": "10.7.7.7" },
      body: JSON.stringify({ email: "ann@example.com", redirectTo: "/reset-password" }),
    }),
  );
  expect(answer.status).toBe(400);
  expect(tokens()).toBe(before);
});

const resetRows = (userId: string) =>
  getDb()
    .select()
    .from(verification)
    .where(like(verification.identifier, "reset-password:%"))
    .all()
    .filter((row) => row.value === userId);

test("asking again while held back doesn't extend the wait: the mail comes two minutes after the last mail, not the last ask", async () => {
  sent.length = 0;
  clearThrottle();
  await ask("ann@example.com");
  await wait();
  expect(sent.length).toBe(1);
  const rowsAfterFirst = resetRows(ann.id).length;
  for (let i = 0; i < 4; i++) {
    expect((await ask("ann@example.com")).status).toBe(200);
    await wait();
  }
  expect(sent.length).toBe(1);
  expect(resetRows(ann.id).length).toBe(rowsAfterFirst); // held-back requests leave no working link behind

  // two minutes after the mail (however many times they asked meanwhile) they can have another
  getDb()
    .update(verification)
    .set({ createdAt: new Date(Date.now() - 2 * 60_000 - 1000) })
    .run();
  await ask("ann@example.com");
  await wait();
  expect(sent.length).toBe(2);
});

test("two requests at once for one address send exactly one mail", async () => {
  sent.length = 0;
  clearThrottle();
  const answers = await Promise.all([ask("ann@example.com"), ask("ann@example.com"), ask("ann@example.com")]);
  await wait();
  expect(answers.map((a) => a.status)).toEqual([200, 200, 200]);
  expect(sent.length).toBe(1);
});

test("a mail that couldn't be sent doesn't hold the person back", async () => {
  const failing = org.createAuth({
    secret: "test-secret-test-secret-test-secret-123456",
    baseUrl: BASE,
    ipHeader: "x-test-ip",
    sendResetPassword: async () => {
      throw new Error("smtp down");
    },
  });
  const log = console.error;
  console.error = () => undefined;
  try {
    clearThrottle();
    await failing.handler(
      new Request(`${BASE}/api/auth/request-password-reset`, {
        method: "POST",
        headers: { origin: BASE, "content-type": "application/json", "x-test-ip": "10.8.8.8" },
        body: JSON.stringify({ email: "ann@example.com", redirectTo: "/reset-password" }),
      }),
    );
    await wait();
  } finally {
    console.error = log;
  }
  sent.length = 0;
  await ask("ann@example.com"); // at once, not after two minutes
  await wait();
  expect(sent.length).toBe(1);
});

test("using one link ends the person's other links, and a login approved but not yet collected", async () => {
  sent.length = 0;
  clearThrottle();
  await ask("ann@example.com");
  await wait();
  const first = tokenOf(await openLink(sent[0]?.url as string));
  clearThrottle();
  await ask("ann@example.com");
  await wait();
  const second = tokenOf(await openLink(sent[1]?.url as string));
  expect(first).not.toBe(second);

  // somebody with the old session approved a `track login` of theirs, which has not been collected yet
  getDb()
    .insert(deviceCode)
    .values({
      id: "dc1",
      deviceCode: "device-code-secret",
      userCode: "ABCD1234",
      userId: ann.id,
      expiresAt: new Date(Date.now() + 10 * 60_000),
      status: "approved",
    })
    .run();
  getDb()
    .insert(deviceCode)
    .values({
      id: "dc2",
      deviceCode: "other-device-code",
      userCode: "WXYZ5678",
      userId: owner.id,
      expiresAt: new Date(Date.now() + 10 * 60_000),
      status: "approved",
    })
    .run();

  expect((await call("/reset-password", { json: { token: second, newPassword: "after both links 1" } })).status).toBe(
    200,
  );
  expect((await call("/reset-password", { json: { token: first, newPassword: "the stolen older link" } })).status).toBe(
    400,
  );
  expect((await signIn("ann@example.com", "the stolen older link")).status).not.toBe(200);
  const codes = getDb().select().from(deviceCode).all();
  expect(codes.map((c) => c.id)).toEqual(["dc2"]); // only the person's own is gone
});
