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

test("a name is 1 to 100 characters, at sign-up and when changed; pictures and emails can't be changed", async () => {
  for (const name of ["", "   ", "x".repeat(101), 42])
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
