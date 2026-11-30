import { afterAll, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "track-session-hash-"));
process.env.TRACK_DB = join(dir, "track.db");
const { useBunSqlite } = await import("@track/db/bun");
const { getDb, session, user } = await import("@track/db");
const { eq } = await import("drizzle-orm");
const { createAuth, hashSessionToken, migrateSessionTokens } = await import("../src");
useBunSqlite();

const BASE = "http://track.test";
const auth = createAuth({ secret: "test-secret-test-secret-test-secret-123456", baseUrl: BASE, ipHeader: "x-test-ip" });
let n = 0;
const call = (path: string, init: { json?: unknown; headers?: Record<string, string> } = {}) =>
  auth.handler(
    new Request(`${BASE}/api/auth${path}`, {
      method: init.json === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json", origin: BASE, "x-test-ip": `10.0.0.${++n}`, ...init.headers },
      body: init.json === undefined ? undefined : JSON.stringify(init.json),
    }),
  );
const cookieOf = (r: Response) =>
  r.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

afterAll(() => {
  delete process.env.TRACK_DB;
});

const signUp = async () =>
  call("/sign-up/email", { json: { email: "owner@example.com", password: "correct horse battery", name: "Owner" } });

test("the database keeps a hash of the session token, and the cookie still works", async () => {
  const res = await signUp();
  expect(res.status).toBe(200);
  const cookie = cookieOf(res);
  const rows = getDb().select().from(session).all();
  expect(rows).toHaveLength(1);
  const stored = rows[0]?.token as string;
  expect(stored).toStartWith("h1:");
  // the cookie holds "<token>.<signature>"; the stored value is the hash of the token, not the token itself
  const raw = decodeURIComponent(cookie.split("=")[1] ?? "").split(".")[0] as string;
  expect(raw.length).toBeGreaterThan(20);
  expect(stored).toBe(hashSessionToken(raw));
  expect(stored).not.toContain(raw);

  // the cookie is a login (lookup by raw token finds the hashed row) ...
  const who = await auth.api.getSession({ headers: new Headers({ cookie }) });
  expect(who?.user.email).toBe("owner@example.com");
  // ... and the hash itself is not: presenting what the database holds gets nobody in
  const forged = cookie.replace(raw, stored);
  expect(await auth.api.getSession({ headers: new Headers({ cookie: forged }) })).toBeNull();
  expect(await auth.api.getSession({ headers: new Headers({ authorization: `Bearer ${stored}` }) })).toBeNull();
});

test("sliding the session keeps the cookie valid (the refresh signs the raw token again)", async () => {
  const cookie = cookieOf(
    await call("/sign-in/email", { json: { email: "owner@example.com", password: "correct horse battery" } }),
  );
  // make the session old enough that the next lookup renews it
  getDb()
    .update(session)
    .set({ expiresAt: new Date(Date.now() + 170 * 86_400_000) }) // 10 of its 180 days used
    .run();
  const res = await call("/get-session", { headers: { cookie } });
  expect(res.status).toBe(200);
  const renewed = cookieOf(res);
  expect(renewed).not.toBe("");
  const again = await auth.api.getSession({ headers: new Headers({ cookie: renewed }) });
  expect(again?.user.email).toBe("owner@example.com");
  for (const row of getDb().select().from(session).all()) expect(row.token).toStartWith("h1:");
});

test("sign-out and revoking by token find the hashed row", async () => {
  const cookie = cookieOf(
    await call("/sign-in/email", { json: { email: "owner@example.com", password: "correct horse battery" } }),
  );
  const before = getDb().select().from(session).all().length;
  expect((await call("/sign-out", { json: {}, headers: { cookie } })).status).toBe(200);
  expect(getDb().select().from(session).all().length).toBe(before - 1);
  expect(await auth.api.getSession({ headers: new Headers({ cookie }) })).toBeNull();
});

test("sessions from before hashing are turned into hashes, and their holders stay logged in", async () => {
  const db = getDb();
  const who = db.select().from(user).get();
  const plain = "abcdefghijklmnopqrstuvwxyz012345";
  db.insert(session)
    .values({
      id: "old-session",
      token: plain,
      userId: who?.id as string,
      expiresAt: new Date(Date.now() + 86_400_000),
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .run();
  expect(migrateSessionTokens(db)).toBe(1);
  expect(db.select().from(session).where(eq(session.id, "old-session")).get()?.token).toBe(hashSessionToken(plain));
  expect(migrateSessionTokens(db)).toBe(0); // nothing left, and a hash is never hashed again
  // the old cookie (signed with the server's secret) still finds it: sign what the browser held, as Better Auth did
  const signed = `${plain}.${await (
    async () => {
      const key = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode("test-secret-test-secret-test-secret-123456"),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
      );
      const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(plain));
      return btoa(String.fromCharCode(...new Uint8Array(sig)));
    }
  )()}`;
  const found = await auth.api.getSession({
    headers: new Headers({ authorization: `Bearer ${encodeURIComponent(signed)}` }),
  });
  expect(found?.session.id).toBe("old-session");
});
