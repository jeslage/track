import { afterAll, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { useBunSqlite } = await import("@track/db/bun");
const core = await import("@track/core");
const { createServerApp, createWebConfigHandler, startAuthMode } = await import("../src");
useBunSqlite();
afterAll(() => core.useSyncRole({ kind: "client" }));

const get = (app: ReturnType<typeof createServerApp>, method = "GET") =>
  app.fetch(new Request("http://localhost/api/web/config", { method }));

test("the sign-in page learns whether the first account is still to be made, and nothing else", async () => {
  const app = createServerApp({
    sync: () => new Response("sync", { status: 401 }),
    config: createWebConfigHandler({ setupCode: "abc", canReset: true, title: " Acme time " }),
  });
  const before = await (await get(app)).json();
  expect(before).toEqual({ mode: "setup", needsSetupCode: true, canReset: true, title: "Acme time" });
  expect((await get(app)).headers.get("cache-control")).toBe("no-store");
  expect((await get(app, "POST")).status).toBe(405);

  const { auth } = startAuthMode(
    { secret: "test-secret-test-secret-test-secret-123456", baseUrl: "http://localhost:3600" },
    [],
    {},
  );
  await auth.api.signUpEmail({ body: { name: "Owner", email: "o@example.com", password: "correct horse battery" } });
  expect(await (await get(app)).json()).toEqual({
    mode: "signin",
    needsSetupCode: false,
    canReset: true,
    title: "Acme time",
  });

  const local = createServerApp({
    sync: () => new Response("sync", { status: 401 }),
    config: createWebConfigHandler({ canReset: false }),
  });
  expect(((await (await get(local)).json()) as { needsSetupCode: boolean }).needsSetupCode).toBe(false);
});

test("an invitation link shows its email and role, and an unknown one is a 404", async () => {
  const { actorFor, createInvitation, ownerId } = await import("@track/auth");
  const app = createServerApp({
    sync: () => new Response("sync", { status: 401 }),
    config: createWebConfigHandler({ canReset: false }),
  });
  const owner = ownerId();
  expect(owner).toBeTruthy();
  const actor = actorFor(owner as string);
  expect(actor).toBeTruthy();
  const created = createInvitation({ email: "new@example.com", role: "member" }, actor as never);
  const found = await app.fetch(new Request(`http://localhost/api/web/invitation/${created.id}`));
  expect(await found.json()).toEqual({ email: "new@example.com", role: "member" });
  expect((await app.fetch(new Request("http://localhost/api/web/invitation/nope"))).status).toBe(404);
  expect((await app.fetch(new Request("http://localhost/api/web/other"))).status).toBe(404);
});
