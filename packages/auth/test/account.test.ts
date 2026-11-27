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

// ---- a password is never changed from a signed-in session ----

test("a signed-in session can't change the password at all, even with the right current password", async () => {
  const cookie = cookieOf(await signIn("ann@example.com"));
  const body = { currentPassword: PASSWORD, newPassword: "a brand new passphrase", revokeOtherSessions: true };
  const refused = await call("/change-password", { json: body, headers: { cookie } });
  expect(refused.status).toBe(403);
  expect(((await refused.json()) as { message: string }).message).toContain("link we email you");
  expect((await signIn("ann@example.com")).status).toBe(200); // still the old one
  expect((await signIn("ann@example.com", "a brand new passphrase")).status).not.toBe(200);
  expect(await auth.api.getSession({ headers: new Headers({ cookie }) })).not.toBeNull(); // nothing was ended either
  // not with a device token, and not without a login
  const device = (await signIn("ann@example.com")).headers.get("set-auth-token") as string;
  expect((await call("/change-password", { json: body, headers: { authorization: `Bearer ${device}` } })).status).toBe(
    403,
  );
  expect((await call("/change-password", { json: body })).status).toBe(403);
});

// ---- logging out the other devices ----

const sessionOf = async (cookie: string) => auth.api.getSession({ headers: new Headers({ cookie }) });

test("'log out all other devices' ends every other login of yours and keeps this one; a device token can't do it", async () => {
  const here = cookieOf(await signIn("owner@example.com", PASSWORD));
  const elsewhere = cookieOf(await signIn("owner@example.com", PASSWORD));
  const device = (await signIn("owner@example.com", PASSWORD)).headers.get("set-auth-token") as string;
  const annsSession = cookieOf(await signIn("ann@example.com", PASSWORD));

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
  const cookie = cookieOf(await signIn("ann@example.com", PASSWORD));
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
  const PW = PASSWORD;
  const mine = cookieOf(await signIn("ann@example.com", PW));
  const hijacked = cookieOf(await signIn("ann@example.com", PW));
  const pending = await approvedDeviceCode(hijacked);
  expect((await call("/revoke-other-sessions", { json: {}, headers: { cookie: mine } })).status).toBe(200);
  expect((await collect(pending)).status).not.toBe(200);

  // "log out everywhere" (revoke-sessions) does the same
  const other = cookieOf(await signIn("ann@example.com", PW));
  const again = await approvedDeviceCode(other);
  expect((await call("/revoke-sessions", { json: {}, headers: { cookie: mine } })).status).toBe(200);
  expect((await collect(again)).status).not.toBe(200);

  // somebody else's approved code is not touched
  const ownersCookie = cookieOf(await signIn("owner@example.com"));
  const ownersCode = await approvedDeviceCode(ownersCookie);
  const annAgain = cookieOf(await signIn("ann@example.com", PW));
  await call("/revoke-other-sessions", { json: {}, headers: { cookie: annAgain } });
  expect((await collect(ownersCode)).status).toBe(200);
});
