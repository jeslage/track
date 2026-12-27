import { type ChildProcess, spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";

const TOKEN = "0123456789abcdef0123456789abcdef";
const dir = mkdtempSync(join(tmpdir(), "track-serve-"));
const children: ChildProcess[] = [];
afterAll(() => {
  for (const c of children) c.kill();
});

/** Starts `serve.ts` on Node (through tsx) and resolves with the address it prints. */
function start(env: Record<string, string>): Promise<string> {
  const child = spawn(process.execPath, ["--import", "tsx", join(import.meta.dirname, "../src/serve.ts")], {
    cwd: join(import.meta.dirname, ".."),
    env: { ...process.env, PORT: "0", TRACK_DB: join(dir, `${children.length}.db`), ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.push(child);
  return new Promise((resolve, reject) => {
    let out = "";
    let err = "";
    child.stderr?.on("data", (d) => {
      err += d;
    });
    child.stdout?.on("data", (d) => {
      out += d;
      const m = /listening (http:\/\/\S+)/.exec(out);
      if (m) resolve(m[1] as string);
    });
    child.on("exit", (code) => reject(new Error(`exited ${code}: ${err}`)));
  });
}

test("the shared-token server runs on Node and checks the token", async () => {
  const base = await start({ TRACK_SERVER_TOKEN: TOKEN });
  expect((await fetch(`${base}/api/v1/me`)).status).toBe(401);
  const me = await fetch(`${base}/api/v1/me`, {
    headers: { authorization: `Bearer ${TOKEN}`, "x-track-protocol": "1" },
  });
  expect(me.status).toBeLessThan(500);
  expect(me.status).not.toBe(401);
});

test("the accounts server runs on Node and serves Better Auth", async () => {
  const base = await start({
    BETTER_AUTH_SECRET: "0123456789abcdef0123456789abcdef0123456789abcdef",
    BETTER_AUTH_URL: "http://localhost:3999",
  });
  expect((await fetch(`${base}/api/v1/me`)).status).toBe(401);
  const auth = await fetch(`${base}/api/auth/ok`);
  expect(auth.status).toBe(200);
});
