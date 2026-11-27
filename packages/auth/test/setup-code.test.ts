import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { useBunSqlite } = await import("@track/db/bun");
const { getDb } = await import("@track/db");
const { createAuth, userCount } = await import("../src");

useBunSqlite();
getDb();

const BASE = "http://track.example.com";
const auth = createAuth({
  secret: "test-secret-test-secret-test-secret-123456",
  baseUrl: BASE,
  setupCode: "letmein-4711",
});
const signUp = (email: string, code?: string) =>
  auth.handler(
    new Request(`${BASE}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { origin: BASE, "content-type": "application/json", ...(code ? { "x-track-setup-code": code } : {}) },
      body: JSON.stringify({ name: "Owner", email, password: "correct horse battery" }),
    }),
  );

test("the first account needs the setup code, so a stranger who finds a fresh server first can't own it", async () => {
  expect((await signUp("stranger@example.com")).status).toBe(403); // no code
  expect((await signUp("stranger@example.com", "letmein-4710")).status).toBe(403); // wrong code
  expect(userCount()).toBe(0);

  expect((await signUp("owner@example.com", "letmein-4711")).status).toBe(200);
  expect(userCount()).toBe(1);
});

// (the sign-up rate limit is five a minute, so these tests stay under it)
test("after that nobody can register, with or without the code", async () => {
  expect((await signUp("second@example.com", "letmein-4711")).status).toBe(403);
  expect((await signUp("second@example.com")).status).toBe(403);
  expect(userCount()).toBe(1);
});
