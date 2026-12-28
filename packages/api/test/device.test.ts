import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ApiError } from "@track/shared/api-error";

// The sync methods of a device (the desktop app), for real: a headless server with a shared token, and this process as
// the one device. A context without a `device` (what a server gives) must refuse all of them.

const dir = mkdtempSync(join(tmpdir(), "track-device-"));
process.env.TRACK_DB = join(dir, "device.db");
process.env.TRACK_CONFIG = join(dir, "device.json");
const { LOCAL_ACTOR, createClient, createProject, addEntry } = await import("@track/core");
const { createLocalApi } = await import("../src/local");
const serve = join(import.meta.dir, "../../server/src/serve.ts");
const TOKEN = "0123456789abcdef0123456789abcdef";

let server: Bun.Subprocess<"ignore", "pipe", "pipe">;
let url = "";
beforeAll(async () => {
  server = Bun.spawn(["bun", serve], {
    env: {
      ...process.env,
      TRACK_DB: join(dir, "server.db"),
      TRACK_SERVER_TOKEN: TOKEN,
      TRACK_SERVER_USER: "me",
      PORT: "0",
    },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const first = await server.stdout.getReader().read();
  url = new TextDecoder().decode(first.value).match(/listening (\S+)/)?.[1] ?? "";
});
afterAll(() => {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
});

const base = { actor: LOCAL_ACTOR, zone: "UTC", locale: "en" };
const opened: string[] = [];
const device = createLocalApi({ ...base, device: { openUrl: (u) => void opened.push(u), userAgent: "track-test" } });
const server_ = createLocalApi(base);

const failure = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) return e;
    throw e;
  }
  throw new Error("expected the call to fail");
};

test("without a device every sync method is refused", async () => {
  for (const call of [
    () => server_.sync.status(),
    () => server_.sync.run(),
    () => server_.sync.logout({}),
    () => server_.sync.loginToken({ url: "http://localhost:1", token: "x" }),
    () => server_.sync.loginStart({ url: "http://localhost:1" }),
    () => server_.sync.loginFinish({}),
  ])
    expect((await failure(call())).code).toBe("sync.unavailable");
});

test("log in with a token: asks before uploading, then syncs, and logs out", async () => {
  expect((await device.sync.status()).loggedIn).toBe(false);
  const client = createClient({ name: "Acme", code: "AC" });
  const project = createProject({ name: "Site", clientId: client.id });
  addEntry({
    projectId: project.id,
    startedAt: new Date(Date.now() - 7_200_000),
    endedAt: new Date(Date.now() - 3_600_000),
  });

  // A database that never synced holds data: the first login must be confirmed.
  const asked = await failure(device.sync.loginToken({ url, token: TOKEN }));
  expect(asked.code).toBe("sync.uploadConfirm");
  expect(asked.params?.count).toBeGreaterThan(0);
  expect((await device.sync.status()).loggedIn).toBe(false);
  expect(existsSync(process.env.TRACK_CONFIG as string)).toBe(false);

  const done = await device.sync.loginToken({ url, token: TOKEN, uploadExisting: true });
  expect(done.summary.pushed.accepted).toBe(1);
  const status = await device.sync.status();
  expect(status).toMatchObject({ loggedIn: true, pending: 0 });
  expect(status.lastSyncedAt).not.toBeNull();

  expect((await device.sync.run()).pushed.accepted).toBe(0);
  expect((await device.sync.logout({})).wasLoggedIn).toBe(true);
  expect((await device.sync.status()).loggedIn).toBe(false);
  expect((await failure(device.sync.run())).code).toBe("sync.notLoggedIn");
});

test("a server without accounts says it needs a token instead of a browser login", async () => {
  expect((await failure(device.sync.loginStart({ url }))).code).toBe("sync.needsToken");
  expect(opened).toEqual([]);
});
