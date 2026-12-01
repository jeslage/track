import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "track-profile-cli-"));
const cli = join(import.meta.dir, "../src/index.ts");
const serve = join(import.meta.dir, "../../../packages/server/src/serve.ts");
const TOKEN = "profile-test-token-profile-test-token";
let server: ReturnType<typeof Bun.spawn> | undefined;
let url = "";

// No TRACK_DB/TRACK_CONFIG: the profiles decide, inside a throwaway home.
const env = {
  ...process.env,
  HOME: dir,
  XDG_DATA_HOME: join(dir, "data"),
  XDG_CONFIG_HOME: join(dir, "config"),
  TRACK_MIN_SECONDS: "0",
  TRACK_AUTO_SYNC: "0",
  NO_COLOR: "1",
} as Record<string, string | undefined>;
for (const k of ["TRACK_DB", "TRACK_CONFIG", "TRACK_PROFILE", "TRACK_PROFILES", "TRACK_SYNC_MODE"]) delete env[k];

async function track(...args: string[]) {
  const p = Bun.spawn(["bun", "run", cli, ...args], { env, cwd: dir, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, code, all: out + err };
}
const status = async (...pre: string[]) => JSON.parse((await track(...pre, "status", "--json")).out);

beforeAll(async () => {
  const probe = Bun.serve({ port: 0, fetch: () => new Response("") });
  const port = probe.port as number;
  await probe.stop(true);
  url = `http://localhost:${port}`;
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
}, 30_000);
afterAll(() => {
  server?.kill();
  rmSync(dir, { recursive: true, force: true });
}, 30_000);

test("profiles keep their data apart, and the current one is the default", async () => {
  expect((await track("profile", "add", "work")).code).toBe(0);
  expect((await track("profile", "add", "private")).code).toBe(0);
  expect((await track("profile", "add", "work")).code).toBe(1); // taken
  expect((await track("profile", "add", "Bad Name")).code).toBe(1);

  expect((await track("--profile", "work", "project", "add", "Alpha", "--no-link", "-y")).code).toBe(0);
  expect((await track("--profile", "work", "start", "-p", "Alpha")).code).toBe(0);

  const work = await status("--profile", "work");
  expect(work.running?.project).toBe("Alpha");
  expect(work.profile).toBe("work");
  expect((await status("--profile", "private")).running).toBeNull();
  expect((await status()).running).toBeNull(); // nothing current yet: the default database
  expect((await status()).profile).toBeNull();

  expect((await track("profile", "use", "work")).code).toBe(0);
  expect((await status()).running?.project).toBe("Alpha");
  expect((await status("--profile", "default")).running).toBeNull(); // `default` beats `current`
  expect((await track("profile", "use", "nope")).code).toBe(1);
  expect((await track("--profile", "nope", "status")).code).toBe(1);

  const shown = JSON.parse((await track("profile", "show", "--json")).out);
  expect(shown.name).toBe("work");
  expect(shown.db).toContain(join("profiles", "work", "track.db"));
  expect((await track("--profile", "work", "stop")).code).toBe(0);
}, 30_000);

test("a server only ever gets the profile that logged in to it", async () => {
  expect((await track("--profile", "private", "project", "add", "Secret", "--no-link", "-y")).code).toBe(0);
  // `work` holds Alpha, which is meant for this server; `private` holds Secret, which is not
  const login = await track("--profile", "work", "login", url, "--token", TOKEN, "--no-sync", "--upload-existing");
  expect(login.code).toBe(0);
  expect((await status("--profile", "work")).sync.linked).toBe(false); // not synced yet
  expect((await track("--profile", "work", "sync")).code).toBe(0);
  expect((await status("--profile", "work")).sync.linked).toBe(true);
  expect((await status("--profile", "private")).sync.linked).toBe(false);
  const projects = JSON.parse((await track("--profile", "work", "project", "list", "--json")).out);
  expect(projects.map((p: { name: string }) => p.name)).toEqual(["Alpha"]);
}, 30_000);

test("logging a database that holds data into a server needs a yes", async () => {
  // `private` holds a project and was never synced: --yes-less login must not upload it unasked (no tty = refused)
  const refused = await track("--profile", "private", "login", url, "--token", TOKEN, "--no-sync");
  expect(refused.code).not.toBe(0);
  const server = async () =>
    JSON.parse((await track("profile", "list", "--json")).out).find((p: { name: string }) => p.name === "private")
      .server;
  expect(await server()).toBeNull(); // not logged in
  const allowed = await track("--profile", "private", "login", url, "--token", TOKEN, "--no-sync", "--upload-existing");
  expect(allowed.code).toBe(0);
  expect(await server()).toContain("localhost");
}, 30_000);

test("remove keeps the files unless told otherwise, and refuses the profile in use", async () => {
  expect((await track("--profile", "work", "profile", "remove", "work")).code).toBe(1);
  expect((await track("profile", "remove", "private")).code).toBe(0);
  expect((await track("profile", "remove", "private")).code).toBe(1); // already gone
  const listed = JSON.parse((await track("profile", "list", "--json")).out);
  expect(listed.map((p: { name: string }) => p.name).sort()).toEqual(["default", "work"]);
}, 30_000);
