import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Accounts, for real: a headless server in accounts mode and two "devices", each driven through the actual CLI. The
// browser's part (sign up, approve a login) is done by calling the server's endpoints, as the dashboard would.

const dir = mkdtempSync(join(tmpdir(), "track-auth-"));
const cli = join(import.meta.dir, "../src/index.ts");
const serve = join(import.meta.dir, "../../../packages/server/src/serve.ts");
const SECRET = "0123456789abcdef0123456789abcdef-secret";
const EMAIL = "owner@example.com";
const PASSWORD = "correct horse battery";

// biome-ignore lint/suspicious/noExplicitAny: parsed output, asserted field by field
type Json = any;
type Result = { code: number; out: string; json: Json };

let server: Bun.Subprocess<"ignore", "pipe", "pipe">;
let base = "";
let cookie = "";

async function freePort() {
  const probe = Bun.serve({ port: 0, fetch: () => new Response("") });
  const port = probe.port;
  await probe.stop(true);
  return port;
}

beforeAll(async () => {
  const port = await freePort();
  base = `http://localhost:${port}`;
  server = Bun.spawn(["bun", serve], {
    env: {
      ...process.env,
      TRACK_DB: join(dir, "server.db"),
      BETTER_AUTH_SECRET: SECRET,
      BETTER_AUTH_URL: base,
      TRACK_DEVICE_INTERVAL: "1s", // the real default is 5s
      PORT: String(port),
    },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const first = await server.stdout.getReader().read();
  expect(new TextDecoder().decode(first.value)).toContain("(accounts)");
});
afterAll(() => {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
});

const authApi = (path: string, init: { json?: unknown; headers?: Record<string, string> } = {}) =>
  fetch(`${base}/api/auth${path}`, {
    method: init.json === undefined ? "GET" : "POST",
    headers: {
      origin: base,
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
      ...(init.headers ?? {}),
    },
    body: init.json === undefined ? undefined : JSON.stringify(init.json),
  });

function device(name: string) {
  const config = join(dir, `${name}.json`);
  const env = {
    ...process.env,
    TRACK_DB: join(dir, `${name}.db`),
    TRACK_CONFIG: config,
    TRACK_MIN_SECONDS: "0",
    TRACK_AUTO_SYNC: "0",
    TRACK_NO_BROWSER: "1",
    NO_COLOR: "1",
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
  /** `track login`, with the owner approving the code the CLI shows, like a browser would. */
  const login = async (): Promise<Result & { userCode: string }> => {
    const p = Bun.spawn(["bun", "run", cli, "login", base, "-y"], {
      env,
      cwd: dir,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    });
    const reader = p.stdout.getReader();
    let text = "";
    let userCode = "";
    while (!userCode) {
      const { value, done } = await reader.read();
      if (done) break;
      text += new TextDecoder().decode(value);
      // biome-ignore lint/suspicious/noControlCharactersInRegex: strips the colors clack adds
      userCode = text.replace(/\x1b\[[0-9;]*m/g, "").match(/code\s+([A-Z0-9]{8})/)?.[1] ?? "";
    }
    if (userCode) {
      expect((await authApi(`/device?user_code=${userCode}`)).status).toBe(200); // the owner opens the page...
      expect((await authApi("/device/approve", { json: { userCode } })).status).toBe(200); // ...and approves
    }
    const rest = await (async () => {
      let chunk = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return chunk;
        chunk += new TextDecoder().decode(value);
      }
    })();
    const [stderr, code] = await Promise.all([new Response(p.stderr).text(), p.exited]);
    return { code, out: text + rest + stderr, json: null, userCode };
  };
  return Object.assign(run, { config, login, token: () => JSON.parse(readFileSync(config, "utf8")).token as string });
}

const A = device("a");
const B = device("b");

test("the owner signs up once, and nobody can after that", async () => {
  const signUp = await authApi("/sign-up/email", { json: { name: "Owner", email: EMAIL, password: PASSWORD } });
  expect(signUp.status).toBe(200);
  const second = await authApi("/sign-up/email", {
    json: { name: "Two", email: "two@example.com", password: PASSWORD },
  });
  expect(second.status).toBe(403);

  const signIn = await authApi("/sign-in/email", { json: { email: EMAIL, password: PASSWORD } });
  expect(signIn.status).toBe(200);
  cookie = signIn.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
});

test("without a login the sync API is closed, and a wrong token is refused by the CLI", async () => {
  expect((await fetch(`${base}/api/v1/me`, { headers: { "x-track-protocol": "1" } })).status).toBe(401);
  const wrong = await A("login", base, "--token", "not-a-login-not-a-login-xx", "-y");
  expect(wrong.code).toBe(1);
  expect(wrong.out).toContain("login");
  expect(existsSync(A.config)).toBe(false);
});

test("a device logs in through the browser flow, and its data syncs to another device", async () => {
  expect((await A("project", "add", "Alpha", "--no-link", "-y")).code).toBe(0);
  expect((await A("start", "--json", "-p", "Alpha", "first")).code).toBe(0);
  expect((await A("stop", "--json")).code).toBe(0);

  const login = await A.login();
  expect(login.userCode).toMatch(/^[A-Z0-9]{8}$/);
  expect(login.code).toBe(0);
  expect(login.out).toContain("Approved");
  expect(login.out).toContain(`as ${EMAIL}`); // the email, not an opaque id
  expect((await A("whoami", "--json")).json).toMatchObject({ loggedIn: true, online: true, label: EMAIL });

  expect((await B.login()).code).toBe(0);
  const alpha = (await B("project", "list", "--json")).json.find((p: Json) => p.name === "Alpha");
  expect(alpha).toBeDefined();
  expect((await B("status", "--json")).json.sync).toMatchObject({ linked: true, authFailed: false });
});

test("each login is a device the owner can see by its machine name", async () => {
  const listed = (await (await authApi("/list-sessions")).json()) as Json[];
  const devices = listed.filter((s) => String(s.userAgent).startsWith("track/"));
  expect(devices).toHaveLength(2);
  expect(devices[0].userAgent).toMatch(/^track\/[\d.]+ \(.+\)$/);
});

test("revoking one device ends only its login, and it says so until it logs in again", async () => {
  const aToken = A.token();
  expect((await authApi("/revoke-session", { json: { token: aToken } })).status).toBe(200);

  const refused = await A("sync", "--json");
  expect(refused.code).toBe(1);
  expect(refused.json.error).toContain("track login");
  const status = (await A("status", "--json")).json;
  expect(status.sync.authFailed).toBe(true);
  expect((await A("whoami", "--json")).json).toMatchObject({ online: false, authFailed: true });

  expect((await B("sync", "--json")).code).toBe(0); // the other device is unaffected

  const again = await A.login();
  expect(again.code).toBe(0);
  expect((await A("status", "--json")).json.sync.authFailed).toBe(false);
  expect((await A("sync", "--json")).json.ok).toBe(true);
});

test("logging out ends the login on the server too", async () => {
  const token = A.token();
  const out = await A("logout");
  expect(out.code).toBe(0);
  expect(out.out).toContain("ended on the server");
  expect(existsSync(A.config)).toBe(false);
  const reuse = await fetch(`${base}/api/v1/me`, {
    headers: { authorization: `Bearer ${token}`, "x-track-protocol": "1" },
  });
  expect(reuse.status).toBe(401); // a copied token is dead
});
