import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { useBunSqlite } = await import("@track/db/bun");
const { createAuth } = await import("@track/auth");
const { createServerApp, createWebConfigHandler } = await import("../src");
useBunSqlite();

const get = (app: ReturnType<typeof createServerApp>, method = "GET") =>
  app.fetch(new Request("http://localhost/api/web/config", { method }));

test("the sign-in page learns whether the first account is still to be made, and nothing else", async () => {
  const app = createServerApp({
    sync: () => new Response("sync", { status: 401 }),
    config: createWebConfigHandler({ setupCode: "abc", canReset: true }),
  });
  const before = await (await get(app)).json();
  expect(before).toEqual({ mode: "setup", needsSetupCode: true, canReset: true });
  expect((await get(app)).headers.get("cache-control")).toBe("no-store");
  expect((await get(app, "POST")).status).toBe(405);

  const auth = createAuth({ secret: "test-secret-test-secret-test-secret-123456", baseUrl: "http://localhost:3600" });
  await auth.api.signUpEmail({ body: { name: "Owner", email: "o@example.com", password: "correct horse battery" } });
  expect(await (await get(app)).json()).toEqual({ mode: "signin", needsSetupCode: false, canReset: true });

  const local = createServerApp({
    sync: () => new Response("sync", { status: 401 }),
    config: createWebConfigHandler({ canReset: false }),
  });
  expect(((await (await get(local)).json()) as { needsSetupCode: boolean }).needsSetupCode).toBe(false);
});
