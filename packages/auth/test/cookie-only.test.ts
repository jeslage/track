import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { useBunSqlite } = await import("@track/db/bun");
const { getDb } = await import("@track/db");
const { cookieOnlyHeaders, createAuth } = await import("../src");

useBunSqlite();
getDb();

const BASE = "http://localhost:3779";
const auth = createAuth({ secret: "test-secret-test-secret-test-secret-123456", baseUrl: BASE, ipHeader: "x-test-ip" });

test("a device's bearer token is not a browser login: the dashboard reads the cookie only", async () => {
  const signUp = await auth.handler(
    new Request(`${BASE}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { origin: BASE, "content-type": "application/json", "x-test-ip": "10.0.0.1" },
      body: JSON.stringify({ name: "Owner", email: "owner@example.com", password: "correct horse battery" }),
    }),
  );
  const token = signUp.headers.get("set-auth-token") as string;
  expect(token).toBeTruthy();

  const withBearer = new Headers({ authorization: `Bearer ${token}`, cookie: "better-auth.session_token=junk" });
  // Better Auth alone honors the bearer, which is why the dashboard must not hand it the request's headers...
  expect(await auth.api.getSession({ headers: withBearer })).not.toBeNull();
  // ...and with the cookie only, the device's token is nothing.
  expect(await auth.api.getSession({ headers: cookieOnlyHeaders(withBearer) })).toBeNull();
  expect([...cookieOnlyHeaders(withBearer).keys()]).toEqual(["cookie"]);
  expect([...cookieOnlyHeaders(new Headers({ authorization: "Bearer x" })).keys()]).toEqual([]);
});
