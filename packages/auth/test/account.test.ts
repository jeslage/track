import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { useBunSqlite } = await import("@track/db/bun");
const { getDb, user } = await import("@track/db");
const { eq } = await import("drizzle-orm");
const org = await import("../src");

useBunSqlite();
getDb();

const BASE = "http://localhost:3782";
const PASSWORD = "correct horse battery";
const auth = org.createAuth({
  secret: "test-secret-test-secret-test-secret-123456",
  baseUrl: BASE,
  ipHeader: "x-test-ip",
  onOwnerCreated: (id) => void org.ensureOrganization(id),
});

let ip = 0;
const call = (path: string, init: { json?: unknown; headers?: Record<string, string> } = {}) =>
  auth.handler(
    new Request(`${BASE}/api/auth${path}`, {
      method: init.json === undefined ? "GET" : "POST",
      headers: {
        origin: BASE,
        "content-type": "application/json",
        "x-test-ip": `10.4.${Math.floor(++ip / 250)}.${ip % 250}`,
        ...(init.headers ?? {}),
      },
      body: init.json === undefined ? undefined : JSON.stringify(init.json),
    }),
  );
const cookieOf = (r: Response) =>
  r.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
const signIn = (email: string, password = PASSWORD) => call("/sign-in/email", { json: { email, password } });
const nameOf = (id: string) => getDb().select().from(user).where(eq(user.id, id)).get()?.name;

const owner = (await auth.api.signUpEmail({ body: { name: "Olivia", email: "owner@example.com", password: PASSWORD } }))
  .user;
const ownerActor = org.actorFor(owner.id) as import("@track/core").Actor;
const ann = (
  await auth.api.signUpEmail({
    body: { name: "Ann", email: "ann@example.com", password: PASSWORD },
    headers: new Headers({
      [org.INVITATION_HEADER]: org.createInvitation({ email: "ann@example.com", role: "member" }, ownerActor).id,
    }),
  })
).user;
const annCookie = cookieOf(await signIn("ann@example.com"));

test("you can change your own name, and the team sees it", async () => {
  expect((await call("/update-user", { json: { name: "Anna Example" }, headers: { cookie: annCookie } })).status).toBe(
    200,
  );
  expect(nameOf(ann.id)).toBe("Anna Example");
  expect(org.listMembers().find((m) => m.userId === ann.id)?.name).toBe("Anna Example");
  expect(org.memberName(ann.id)).toBe("Anna Example");
  expect(nameOf(owner.id)).toBe("Olivia"); // nobody else's
});

test("a name is 1 to 100 visible characters, at sign-up and when changed; pictures and emails can't be changed", async () => {
  for (const name of ["", "   ", "x".repeat(101), 42, "\u200b", "a\nb", "\u0000x", "  padded  ", "\u200b\u200b "])
    expect((await call("/update-user", { json: { name }, headers: { cookie: annCookie } })).status).toBe(400);
  expect((await call("/update-user", { json: { name: "x".repeat(100) }, headers: { cookie: annCookie } })).status).toBe(
    200,
  );

  const image = await call("/update-user", {
    json: { image: "https://evil.example/x.png" },
    headers: { cookie: annCookie },
  });
  expect(image.status).toBe(400);
  const email = await call("/update-user", { json: { email: "other@example.com" }, headers: { cookie: annCookie } });
  expect(email.status).toBe(400);
  expect(getDb().select().from(user).where(eq(user.id, ann.id)).get()?.email).toBe("ann@example.com");

  const long = await call("/sign-up/email", {
    json: { name: "y".repeat(101), email: "new@example.com", password: PASSWORD },
  });
  expect(long.status).toBe(400);
});

test("a device's token can't change the account, and without a login nothing changes", async () => {
  const device = (await signIn("ann@example.com")).headers.get("set-auth-token") as string;
  const viaDevice = await call("/update-user", {
    json: { name: "Hijacked" },
    headers: { authorization: `Bearer ${device}` },
  });
  expect(viaDevice.status).toBe(403);
  expect((await call("/update-user", { json: { name: "Nobody" } })).status).toBe(401);
  expect(nameOf(ann.id)).toBe("x".repeat(100));
});

// ---- changing your password ----

const NEW = "a brand new passphrase";
const change = (cookie: string, body: Record<string, unknown>, extra: Record<string, string> = {}) =>
  call("/change-password", { json: body, headers: { cookie, ...extra } });
const sessionOf = async (cookie: string) => auth.api.getSession({ headers: new Headers({ cookie }) });

test("a wrong current password changes nothing", async () => {
  const cookie = cookieOf(await signIn("ann@example.com"));
  const refused = await change(cookie, { currentPassword: "not my password", newPassword: NEW });
  expect(refused.status).toBe(400);
  expect(((await refused.json()) as { message: string }).message).toMatch(/invalid password|incorrect/i); // what the form looks for
  expect((await signIn("ann@example.com")).status).toBe(200); // still the old one
  expect((await signIn("ann@example.com", NEW)).status).not.toBe(200);
});

test("a too short new password is refused", async () => {
  const cookie = cookieOf(await signIn("ann@example.com"));
  expect((await change(cookie, { currentPassword: PASSWORD, newPassword: "short" })).status).toBe(400);
  expect((await signIn("ann@example.com")).status).toBe(200);
});

test("changing it keeps your other logins unless you ask to end them", async () => {
  const here = cookieOf(await signIn("ann@example.com"));
  const other = cookieOf(await signIn("ann@example.com"));
  const device = (await signIn("ann@example.com")).headers.get("set-auth-token") as string;

  const changed = await change(here, { currentPassword: PASSWORD, newPassword: NEW, revokeOtherSessions: false });
  expect(changed.status).toBe(200);
  expect((await signIn("ann@example.com", NEW)).status).toBe(200);
  expect((await signIn("ann@example.com", PASSWORD)).status).not.toBe(200);
  expect(await sessionOf(other)).not.toBeNull();
  expect(await auth.api.getSession({ headers: new Headers({ authorization: `Bearer ${device}` }) })).not.toBeNull();
});

test("with 'sign out everywhere else' every other login ends, devices too, and this browser carries on", async () => {
  const here = cookieOf(await signIn("ann@example.com", NEW));
  const other = cookieOf(await signIn("ann@example.com", NEW));
  const device = (await signIn("ann@example.com", NEW)).headers.get("set-auth-token") as string;
  const ownersSession = cookieOf(await signIn("owner@example.com"));

  const changed = await change(here, {
    currentPassword: NEW,
    newPassword: "yet another passphrase",
    revokeOtherSessions: true,
  });
  expect(changed.status).toBe(200);
  expect(await sessionOf(other)).toBeNull();
  expect(await auth.api.getSession({ headers: new Headers({ authorization: `Bearer ${device}` }) })).toBeNull();
  expect(await sessionOf(cookieOf(changed))).not.toBeNull(); // the answer carries this browser's new login
  expect(await sessionOf(ownersSession)).not.toBeNull(); // nobody else's
});

test("a device's token can't change the password, and the guesses are limited", async () => {
  const device = (await signIn("ann@example.com", "yet another passphrase")).headers.get("set-auth-token") as string;
  const viaDevice = await change(
    "",
    { currentPassword: "yet another passphrase", newPassword: NEW },
    { authorization: `Bearer ${device}` },
  );
  expect(viaDevice.status).toBe(403);

  const cookie = cookieOf(await signIn("ann@example.com", "yet another passphrase"));
  const from = { "x-test-ip": "10.99.99.99" };
  const statuses: number[] = [];
  for (let i = 0; i < 7; i++)
    statuses.push((await change(cookie, { currentPassword: `wrong guess ${i}`, newPassword: NEW }, from)).status);
  expect(statuses.slice(0, 5).every((s) => s === 400)).toBe(true);
  expect(statuses.slice(5)).toEqual([429, 429]);
});

// ---- the notice mail ----

test("a changed password is told to the person, and only a change that happened", async () => {
  const told: { to: string; name: string }[] = [];
  let failing = false;
  const withNotice = org.createAuth({
    secret: "test-secret-test-secret-test-secret-123456",
    baseUrl: BASE,
    ipHeader: "x-test-ip",
    // not async: a callback that throws before it returns anything must not break the request either
    onPasswordChanged: (who) => {
      told.push(who);
      if (failing) throw new Error("formatting broke");
      return Promise.resolve();
    },
  });
  const go = (path: string, json: unknown, headers: Record<string, string> = {}) =>
    withNotice.handler(
      new Request(`${BASE}/api/auth${path}`, {
        method: "POST",
        headers: { origin: BASE, "content-type": "application/json", "x-test-ip": `10.55.0.${++ip}`, ...headers },
        body: JSON.stringify(json),
      }),
    );
  const cookie = cookieOf(await go("/sign-in/email", { email: "owner@example.com", password: PASSWORD }));
  const wait = () => new Promise((r) => setTimeout(r, 20));

  // a wrong current password: nothing changed, nothing said
  expect((await go("/change-password", { currentPassword: "wrong one", newPassword: NEW }, { cookie })).status).toBe(
    400,
  );
  // no login at all, and a new password the server refuses: nothing changed either
  expect((await go("/change-password", { currentPassword: PASSWORD, newPassword: NEW })).status).toBe(401);
  expect((await go("/change-password", { currentPassword: PASSWORD, newPassword: "short" }, { cookie })).status).toBe(
    400,
  );
  await wait();
  expect(told).toEqual([]);

  const changed = await go("/change-password", { currentPassword: PASSWORD, newPassword: NEW }, { cookie });
  expect(changed.status).toBe(200);
  await wait();
  expect(told).toEqual([{ to: "owner@example.com", name: "Olivia" }]);

  // a mail that can't be sent doesn't undo the change
  failing = true;
  const log = console.error;
  console.error = () => undefined;
  try {
    const again = await go(
      "/change-password",
      { currentPassword: NEW, newPassword: "a third passphrase 3" },
      { cookie },
    );
    expect(again.status).toBe(200);
    await wait();
  } finally {
    console.error = log;
  }
  expect(told.length).toBe(2);
  expect((await signIn("owner@example.com", "a third passphrase 3")).status).toBe(200);
});

test("without a notice function a password change just works", async () => {
  const cookie = cookieOf(await signIn("ann@example.com", "yet another passphrase"));
  expect(
    (
      await change(
        cookie,
        { currentPassword: "yet another passphrase", newPassword: "plain change 4" },
        { "x-test-ip": "10.66.0.1" },
      )
    ).status,
  ).toBe(200);
});

// ---- logging out the other devices ----

test("'log out all other devices' ends every other login of yours and keeps this one; a device token can't do it", async () => {
  const here = cookieOf(await signIn("owner@example.com", "a third passphrase 3"));
  const elsewhere = cookieOf(await signIn("owner@example.com", "a third passphrase 3"));
  const device = (await signIn("owner@example.com", "a third passphrase 3")).headers.get("set-auth-token") as string;
  const annsSession = cookieOf(await signIn("ann@example.com", "plain change 4"));

  const viaDevice = await call("/revoke-other-sessions", { json: {}, headers: { authorization: `Bearer ${device}` } });
  expect(viaDevice.status).toBe(403);
  expect(await sessionOf(elsewhere)).not.toBeNull();

  expect((await call("/revoke-other-sessions", { json: {}, headers: { cookie: here } })).status).toBe(200);
  expect(await sessionOf(here)).not.toBeNull();
  expect(await sessionOf(elsewhere)).toBeNull();
  expect(await auth.api.getSession({ headers: new Headers({ authorization: `Bearer ${device}` }) })).toBeNull();
  expect(await sessionOf(annsSession)).not.toBeNull(); // somebody else's login is not touched
});

test("emoji and non-Latin names are fine, including joined emoji", async () => {
  const cookie = cookieOf(await signIn("ann@example.com", "plain change 4"));
  for (const name of ["Zoë Müller", "山田 太郎", "🙂", "👨\u200d👩\u200d👧 Family"])
    expect((await call("/update-user", { json: { name }, headers: { cookie } })).status).toBe(200);
});

// ---- device logins approved but not collected ----

/** Somebody with this cookie starts a `track login` and approves it; collecting it comes later. */
async function approvedDeviceCode(cookie: string) {
  const code = (await (await call("/device/code", { json: { client_id: "track-cli" } })).json()) as {
    device_code: string;
    user_code: string;
  };
  await call(`/device?user_code=${code.user_code}`, { headers: { cookie } });
  expect((await call("/device/approve", { json: { userCode: code.user_code }, headers: { cookie } })).status).toBe(200);
  return code.device_code;
}
const collect = (deviceCode: string) =>
  call("/device/token", {
    json: {
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      device_code: deviceCode,
      client_id: "track-cli",
    },
  });

test("ending the other logins also ends a device login that was approved but not collected", async () => {
  const PW = "plain change 4";
  const here = cookieOf(await signIn("ann@example.com", PW));
  const attacker = cookieOf(await signIn("ann@example.com", PW));
  const pending = await approvedDeviceCode(attacker);

  // changing the password without ending the others leaves it (that is what the switch is for)
  const keep = await change(here, { currentPassword: PW, newPassword: "plain change 5", revokeOtherSessions: false });
  expect(keep.status).toBe(200);
  const after = cookieOf(await signIn("ann@example.com", "plain change 5"));
  const kept = await approvedDeviceCode(after);

  expect(
    (
      await change(after, {
        currentPassword: "plain change 5",
        newPassword: "plain change 6",
        revokeOtherSessions: true,
      })
    ).status,
  ).toBe(200);
  expect((await collect(pending)).status).not.toBe(200);
  expect((await collect(kept)).status).not.toBe(200);

  // and the same for "log out all other devices"
  const mine = cookieOf(await signIn("ann@example.com", "plain change 6"));
  const hijacked = cookieOf(await signIn("ann@example.com", "plain change 6"));
  const another = await approvedDeviceCode(hijacked);
  expect((await call("/revoke-other-sessions", { json: {}, headers: { cookie: mine } })).status).toBe(200);
  expect((await collect(another)).status).not.toBe(200);

  // somebody else's approved code is not touched
  const ownersCookie = cookieOf(await signIn("owner@example.com", "a third passphrase 3"));
  const ownersCode = await approvedDeviceCode(ownersCookie);
  const annAgain = cookieOf(await signIn("ann@example.com", "plain change 6"));
  await call("/revoke-other-sessions", { json: {}, headers: { cookie: annAgain } });
  expect((await collect(ownersCode)).status).toBe(200);
});
