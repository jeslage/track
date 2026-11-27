import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Online mode, for real: a headless sync server and devices driven through the actual CLI, with nobody running
// `track sync`. A timer started on one device must be there on the other, and offline the CLI must keep working.

const dir = mkdtempSync(join(tmpdir(), "track-online-"));
const cli = join(import.meta.dir, "../src/index.ts");
const serve = join(import.meta.dir, "../../../packages/server/src/serve.ts");
const TOKEN = "0123456789abcdef0123456789abcdef";

// biome-ignore lint/suspicious/noExplicitAny: parsed CLI output, asserted field by field
type Json = any;
type Result = { code: number; out: string; err: string; json: Json };

let server: Bun.Subprocess<"ignore", "pipe", "pipe"> | undefined;
let port = 0;
const url = () => `http://localhost:${port}`;

async function startServer() {
  server = Bun.spawn(["bun", serve], {
    env: {
      ...process.env,
      TRACK_DB: join(dir, "server.db"),
      TRACK_SERVER_TOKEN: TOKEN,
      TRACK_SERVER_USER: "me",
      PORT: String(port),
    },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const first = await server.stdout.getReader().read();
  expect(new TextDecoder().decode(first.value)).toContain("listening");
}
beforeAll(async () => {
  const probe = Bun.serve({ port: 0, fetch: () => new Response("") });
  port = probe.port as number;
  await probe.stop(true);
  await startServer();
});
afterAll(() => {
  server?.kill();
  rmSync(dir, { recursive: true, force: true });
});

function device(name: string, extraEnv: Record<string, string> = {}) {
  const env = {
    ...process.env,
    TRACK_DB: join(dir, `${name}.db`),
    TRACK_CONFIG: join(dir, `${name}.json`),
    TRACK_MIN_SECONDS: "0",
    TRACK_AUTO_SYNC: "", // not "0": online mode is on, as it is for a user
    TRACK_SYNC_FRESH_MS: "0", // every read asks (the real default skips a read within 5s of a sync)
    NO_COLOR: "1",
    ...extraEnv,
  };
  delete (env as Record<string, string | undefined>).TRACK_SYNC_MODE;
  Object.assign(env, extraEnv);
  return async (...args: string[]): Promise<Result> => {
    const p = Bun.spawn(["bun", "run", cli, ...args], {
      env,
      cwd: dir,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    });
    const [out, err, code] = await Promise.all([
      new Response(p.stdout).text(),
      new Response(p.stderr).text(),
      p.exited,
    ]);
    let json: Json = null;
    try {
      json = JSON.parse(out);
    } catch {}
    return { code, out, err, json };
  };
}

const A = device("a");
const B = device("b");
const running = async (d: typeof A) => (await d("status", "--json")).json.running?.project ?? null;

test("two devices log in", async () => {
  expect((await A("login", url(), "--token", TOKEN, "-y")).code).toBe(0);
  expect((await B("login", url(), "--token", TOKEN, "-y")).code).toBe(0);
  expect((await A("config", "sync")).out).toContain("sync: online"); // the default
});

test("a timer started on one device is on the other with nobody syncing, and stopping there is seen here", async () => {
  expect((await A("project", "add", "Alpha", "--no-link", "-y")).code).toBe(0);
  expect((await A("start", "--json", "-p", "Alpha", "from A")).code).toBe(0);
  expect(await running(B)).toBe("Alpha"); // B never ran `track sync`

  const stopped = await B("stop", "--json");
  expect(stopped.code).toBe(0);
  expect(stopped.json.stopped.project).toBe("Alpha");
  expect(await running(A)).toBeNull(); // and A sees it without syncing either
  expect((await A("status", "--json")).json.sync).toMatchObject({ pending: 0, mode: "online" });
});

test("local mode keeps a device to its own database until it syncs", async () => {
  expect((await B("config", "sync", "local")).code).toBe(0);
  expect((await A("start", "--json", "-p", "Alpha", "second")).code).toBe(0);
  expect(await running(B)).toBeNull(); // not pulled
  expect((await B("sync", "--json")).code).toBe(0);
  expect(await running(B)).toBe("Alpha");
  expect((await B("whoami", "--json")).json).toMatchObject({ mode: "local" });
  expect((await B("config", "sync", "online")).code).toBe(0);
  expect((await B("stop", "--json")).code).toBe(0);

  // the environment decides over the stored choice
  const C = device("c", { TRACK_SYNC_MODE: "local" });
  expect((await C("login", url(), "--token", TOKEN, "-y")).code).toBe(0);
  expect((await C("config", "sync")).out).toContain("set by TRACK_SYNC_MODE");
});

test("without the server a command works on the local copy, says so once, and the change goes out later", async () => {
  server?.kill();
  await server?.exited;
  const started = await B("start", "-p", "Alpha", "offline work");
  expect(started.code).toBe(0);
  expect(started.err).toContain("working offline");

  const json = await B("status", "--json"); // JSON output stays clean
  expect(json.err).toBe("");
  expect(json.json.running.project).toBe("Alpha");
  expect(json.json.sync.pending).toBeGreaterThan(0);

  await startServer();
  expect((await B("sync", "--json")).json).toMatchObject({ ok: true });
  expect((await B("status", "--json")).json.sync.pending).toBe(0);
  expect(await running(A)).toBe("Alpha"); // A's next command pulls it
});

test("a read soon after a sync doesn't ask the server again, and an unreachable server is tried once, not every time", async () => {
  const D = device("d", { TRACK_SYNC_FRESH_MS: "60000" });
  expect((await D("login", url(), "--token", TOKEN, "-y")).code).toBe(0);
  server?.kill();
  await server?.exited;
  expect((await D("status")).err).toBe(""); // fresh: no attempt, so nothing to complain about

  const first = await D("stop"); // a write always tries to sync, and finds the server gone
  expect(first.err).toContain("working offline");
  expect((await D("start", "-p", "Alpha", "again")).err).toBe(""); // within the cooldown: stays local, no second try
});
