import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The whole thing, for real: a headless sync server and two "devices" (separate databases and config files), each
// driven through the actual CLI.

const dir = mkdtempSync(join(tmpdir(), "track-sync-"));
const cli = join(import.meta.dir, "../src/index.ts");
const serve = join(import.meta.dir, "../../../packages/server/src/serve.ts");
const TOKEN = "0123456789abcdef0123456789abcdef";

// biome-ignore lint/suspicious/noExplicitAny: parsed CLI output, asserted field by field
type Json = any;
type Result = { code: number; out: string; json: Json };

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
  const first = await server.stdout.getReader().read(); // "listening http://localhost:PORT"
  url = new TextDecoder().decode(first.value).match(/listening (\S+)/)?.[1] ?? "";
  expect(url).toStartWith("http://");
});
afterAll(() => {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
});

function device(name: string, extraEnv: Record<string, string> = {}) {
  const env = {
    ...process.env,
    TRACK_DB: join(dir, `${name}.db`),
    TRACK_CONFIG: join(dir, `${name}.json`),
    TRACK_MIN_SECONDS: "0",
    TRACK_AUTO_SYNC: "0", // syncing is explicit here; one test turns it on
    NO_COLOR: "1",
    ...extraEnv,
  };
  const run = async (...args: string[]): Promise<Result> => {
    const p = Bun.spawn(["bun", "run", cli, ...args], {
      env,
      cwd: dir,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(p.stdout).text(),
      new Response(p.stderr).text(),
      p.exited,
    ]);
    let json: Json = null;
    try {
      json = JSON.parse(stdout);
    } catch {}
    return { code, out: stdout + stderr, json };
  };
  return Object.assign(run, { config: join(dir, `${name}.json`) });
}

const A = device("a");
const B = device("b");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const key = async (d: typeof A, name: string) =>
  (await d("project", "list", "--json")).json.find((p: Json) => p.name === name);

test("a wrong token is refused and nothing is stored", async () => {
  const r = await A("login", url, "--token", "not-the-token-not-the-token-xx", "-y");
  expect(r.code).toBe(1);
  expect(r.out).toContain("token");
  expect(existsSync(A.config)).toBe(false);
  expect((await A("sync", "--json")).json.error).toContain("Not logged in");
});

test("a device with data logs in and uploads it; the server numbers it", async () => {
  expect((await A("client", "add", "Acme", "--code", "AC")).code).toBe(0);
  expect((await A("project", "add", "Alpha", "--no-link", "-y", "-c", "Acme")).code).toBe(0);
  expect((await A("start", "--json", "-p", "Alpha", "first")).code).toBe(0);
  expect((await A("stop", "--json")).code).toBe(0);

  const login = await A("login", url, "--token", TOKEN, "-y");
  expect(login.code).toBe(0);
  expect(login.out).toContain("Logged in");
  expect(login.out).toContain("1 project");

  const status = (await A("status", "--json")).json;
  expect(status.sync).toMatchObject({ linked: true, pending: 0 });
  expect(status.sync.lastSyncedAt).not.toBeNull();

  const again = await A("sync", "--json");
  expect(again.json).toMatchObject({ ok: true, blocked: 0 });
  expect(again.json.pulled.applied).toBe(0);
});

test("a second device pulls the project and the entry", async () => {
  expect((await B("login", url, "--token", TOKEN, "-y")).code).toBe(0);
  const alphaB = await key(B, "Alpha");
  const alphaA = await key(A, "Alpha");
  expect(alphaB.key).toBe(alphaA.key);
  expect(alphaB.client.name).toBe("Acme");
  expect((await B("status", "--json")).json.todayMs).toBeGreaterThan(-1);
  expect((await B("whoami", "--json")).json).toMatchObject({ loggedIn: true, online: true, userId: "me", pending: 0 });
});

test("timers started on both devices: the later start wins on both", async () => {
  await A("start", "--json", "-p", "Alpha", "on A");
  await sleep(30);
  await B("start", "--json", "-p", "Alpha", "on B"); // B doesn't know about A's timer yet
  const bStarted = (await B("status", "--json")).json.running.startedAt;

  expect((await A("sync", "--json")).code).toBe(0);
  expect((await B("sync", "--json")).code).toBe(0); // the server ends A's timer, since B's started later
  const aSync = await A("sync", "--json");
  expect(aSync.code).toBe(0);
  expect(aSync.json.notes.join(" ")).toContain("ended here"); // and A is told, instead of wondering

  for (const d of [A, B]) {
    const { running } = (await d("status", "--json")).json;
    expect(running.startedAt).toBe(bStarted);
    expect(running.description).toBe("on B");
  }
});

test("a change made on one device (a budget) reaches the other", async () => {
  expect((await B("project", "edit", "Alpha", "--planned", "40")).code).toBe(0);
  expect((await B("sync", "--json")).code).toBe(0);
  expect((await A("sync", "--json")).code).toBe(0);
  expect((await key(A, "Alpha")).plannedMinutes).toBe(2400);
});

test("with auto-sync on, a command syncs by itself in the background", async () => {
  const auto = device("a", { TRACK_AUTO_SYNC: "1" }); // the same device, background syncing enabled
  expect((await auto("stop", "--json")).code).toBe(0);
  let pending = -1;
  for (let i = 0; i < 40 && pending !== 0; i++) {
    await sleep(250);
    pending = (await auto("status", "--json")).json.sync.pending;
  }
  expect(pending).toBe(0); // nobody ran `track sync`

  await B("sync", "--json");
  expect((await B("status", "--json")).json.running).toBeNull(); // B sees the timer stopped on A
});

test("an unreachable server is reported, and what happened meanwhile waits", async () => {
  server.kill();
  await server.exited;
  expect((await A("start", "--json", "-p", "Alpha", "offline")).code).toBe(0);

  const r = await A("sync", "--json");
  expect(r.code).toBe(1);
  expect(r.json.error).toContain("Can't reach");
  expect((await A("status", "--json")).json.sync.pending).toBeGreaterThan(0);
  expect((await A("whoami", "--json")).json).toMatchObject({ loggedIn: true, online: false });
});

test("logging out forgets the token, and --reset forgets the server too", async () => {
  expect((await A("logout")).code).toBe(0);
  expect(existsSync(A.config)).toBe(false);
  expect((await A("status", "--json")).json.sync.linked).toBe(true); // the database remembers the server

  expect((await A("logout", "--reset")).code).toBe(0);
  const { sync } = (await A("status", "--json")).json;
  expect(sync).toEqual({ linked: false, lastSyncedAt: null, pending: 0, authFailed: false, mode: "online" });
  expect((await A("whoami", "--json")).json.loggedIn).toBe(false);
});
