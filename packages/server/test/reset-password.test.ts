import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The command, as an operator runs it: a separate process with the server's settings, on the server's database.
const dir = mkdtempSync(join(tmpdir(), "track-recovery-"));
const db = join(dir, "server.db");
process.env.TRACK_DB = db;
const script = join(import.meta.dir, "../src/reset-password.ts");
const BASE = "https://track.example.com";
const SECRET = "0123456789abcdef0123456789abcdef-secret";

const { useBunSqlite } = await import("@track/db/bun");
const { getDb } = await import("@track/db");
const auth = await import("@track/auth");
useBunSqlite();
getDb();
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const instance = auth.createAuth({
  secret: SECRET,
  baseUrl: BASE,
  onOwnerCreated: (id) => void auth.ensureOrganization(id),
});
await instance.api.signUpEmail({
  body: { name: "Olivia", email: "owner@example.com", password: "correct horse battery" },
});

async function run(args: string[], env: Record<string, string | undefined> = {}) {
  const p = Bun.spawn(["bun", script, ...args], {
    env: { ...process.env, TRACK_DB: db, BETTER_AUTH_SECRET: SECRET, BETTER_AUTH_URL: BASE, ...env },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, code };
}

test("it prints a link a person can use, and says what using it does", async () => {
  const result = await run(["owner@example.com"]);
  expect(result.code).toBe(0);
  const url = result.out.match(/https:\/\/\S+/)?.[0] ?? "";
  expect(url).toStartWith(`${BASE}/reset-password?token=`);
  expect(result.out).toContain("Olivia");
  expect(result.out).toContain("ends every login");

  // the link really works against the server's own database
  const response = await instance.handler(
    new Request(`${BASE}/api/auth/reset-password`, {
      method: "POST",
      headers: { origin: BASE, "content-type": "application/json", "x-forwarded-for": "10.0.0.1" },
      body: JSON.stringify({ token: new URL(url).searchParams.get("token"), newPassword: "a recovered passphrase" }),
    }),
  );
  expect(response.status).toBe(200);
});

test("it says what is wrong instead of printing anything usable", async () => {
  const unknown = await run(["nobody@example.com"]);
  expect([unknown.code, unknown.out]).toEqual([1, ""]);
  expect(unknown.err).toContain("no member");

  expect((await run([])).code).toBe(2);
  const noSettings = await run(["owner@example.com"], { BETTER_AUTH_SECRET: "", BETTER_AUTH_URL: "" });
  expect([noSettings.code, noSettings.out]).toEqual([1, ""]);
  expect(noSettings.err).toContain("BETTER_AUTH_SECRET");
});
