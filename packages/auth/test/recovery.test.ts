import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { useBunSqlite } = await import("@track/db/bun");
const { getDb, session, user, verification } = await import("@track/db");
const { eq } = await import("drizzle-orm");
const org = await import("../src");

useBunSqlite();
getDb();

const BASE = "http://localhost:3781";
const auth = org.createAuth({
  secret: "test-secret-test-secret-test-secret-123456",
  baseUrl: BASE,
  ipHeader: "x-test-ip",
  onOwnerCreated: (id) => void org.ensureOrganization(id),
});
let ip = 0;
const post = (path: string, json: unknown) =>
  auth.handler(
    new Request(`${BASE}/api/auth${path}`, {
      method: "POST",
      headers: { origin: BASE, "content-type": "application/json", "x-test-ip": `10.3.0.${++ip}` },
      body: JSON.stringify(json),
    }),
  );
const owner = (
  await auth.api.signUpEmail({
    body: { name: "Olivia", email: "owner@example.com", password: "correct horse battery" },
  })
).user;
const tokenOf = (url: string) => new URL(url).searchParams.get("token") as string;

test("the link is the one a mail would carry: it sets a new password once and ends the person's logins", async () => {
  expect((await post("/sign-in/email", { email: "owner@example.com", password: "correct horse battery" })).status).toBe(
    200,
  );
  expect(getDb().select().from(session).where(eq(session.userId, owner.id)).all().length).toBeGreaterThan(0);

  const link = org.createResetLink({ email: "Owner@Example.com ", baseUrl: `${BASE}/` });
  expect(link.name).toBe("Olivia");
  expect(link.url).toStartWith(`${BASE}/reset-password?token=`); // no double slash
  const token = tokenOf(link.url);
  const minutes = (link.expiresAt.getTime() - Date.now()) / 60_000;
  expect(minutes).toBeGreaterThan(58);
  expect(minutes).toBeLessThan(61);

  expect((await post("/reset-password", { token, newPassword: "recovered passphrase" })).status).toBe(200);
  expect((await post("/sign-in/email", { email: "owner@example.com", password: "recovered passphrase" })).status).toBe(
    200,
  );
  expect(
    (await post("/sign-in/email", { email: "owner@example.com", password: "correct horse battery" })).status,
  ).not.toBe(200);
  expect((await post("/reset-password", { token, newPassword: "another passphrase" })).status).toBe(400); // once
});

test("a new link replaces the earlier unused one", async () => {
  const first = tokenOf(org.createResetLink({ email: "owner@example.com", baseUrl: BASE }).url);
  const second = tokenOf(org.createResetLink({ email: "owner@example.com", baseUrl: BASE }).url);
  expect(first).not.toBe(second);
  expect((await post("/reset-password", { token: first, newPassword: "first attempt passphrase" })).status).toBe(400);
  expect((await post("/reset-password", { token: second, newPassword: "second attempt passphrase" })).status).toBe(200);
});

test("an expired link fails", async () => {
  const token = tokenOf(org.createResetLink({ email: "owner@example.com", baseUrl: BASE }).url);
  getDb()
    .update(verification)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(verification.identifier, `reset-password:${token}`))
    .run();
  expect((await post("/reset-password", { token, newPassword: "too late passphrase" })).status).toBe(400);
});

test("only a member gets a link: not an unknown address, and not an account without membership", () => {
  expect(() => org.createResetLink({ email: "nobody@example.com", baseUrl: BASE })).toThrow(/no member/);
  getDb()
    .insert(user)
    .values({ id: "orphan", name: "Orphan", email: "orphan@example.com", createdAt: new Date(), updatedAt: new Date() })
    .run();
  expect(() => org.createResetLink({ email: "orphan@example.com", baseUrl: BASE })).toThrow(/no member/);
});
