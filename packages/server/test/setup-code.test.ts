import { afterAll, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { useBunSqlite } = await import("@track/db/bun");
const core = await import("@track/core");
const { startAuthMode } = await import("../src");

useBunSqlite();
afterAll(() => core.useSyncRole({ kind: "client" }));

const SECRET = "test-secret-test-secret-test-secret-123456";
const quiet = (fn: () => void) => {
  const log = console.log;
  console.log = () => {};
  try {
    fn();
  } finally {
    console.log = log;
  }
};
const signUp = (
  auth: ReturnType<typeof startAuthMode>["auth"],
  base: string,
  code?: string,
  email = "owner@example.com",
) =>
  auth.handler(
    new Request(`${base}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { origin: base, "content-type": "application/json", ...(code ? { "x-track-setup-code": code } : {}) },
      body: JSON.stringify({ name: "Owner", email, password: "correct horse battery" }),
    }),
  );

test("a server that only this machine can reach (localhost) needs no setup code", () => {
  let started: ReturnType<typeof startAuthMode> | undefined;
  quiet(() => {
    started = startAuthMode({ secret: SECRET, baseUrl: "http://localhost:3555" }, [null, "owner"]);
  });
  expect(started?.setupCode).toBeUndefined();
});

test("a server other people can reach makes a setup code, shows it, and honors TRACK_SETUP_CODE", async () => {
  const lines: string[] = [];
  const log = console.log;
  console.log = (...args: unknown[]) => void lines.push(args.join(" "));
  let random: ReturnType<typeof startAuthMode>;
  let fixed: ReturnType<typeof startAuthMode>;
  try {
    random = startAuthMode({ secret: SECRET, baseUrl: "https://track.example.com" }, [null, "owner"]);
    fixed = startAuthMode({ secret: SECRET, baseUrl: "https://track.example.com", setupCode: "from-the-environment" }, [
      null,
      "owner",
    ]);
  } finally {
    console.log = log;
  }
  expect(random.setupCode).toMatch(/^[\w-]{12}$/);
  expect(lines.some((l) => l.includes(random.setupCode as string))).toBe(true); // it is in the log, for whoever runs the server
  expect(fixed.setupCode).toBe("from-the-environment");

  // without the code the stranger is refused; with it the owner is made
  expect((await signUp(random.auth, "https://track.example.com")).status).toBe(403);
  expect((await signUp(random.auth, "https://track.example.com", "wrong-code-xxxx")).status).toBe(403);
  expect((await signUp(random.auth, "https://track.example.com", random.setupCode)).status).toBe(200);
});

test("once there is an owner no code is made or needed any more", () => {
  let again: ReturnType<typeof startAuthMode> | undefined;
  quiet(() => {
    again = startAuthMode({ secret: SECRET, baseUrl: "https://track.example.com" }, [null, "owner"]);
  });
  expect(again?.setupCode).toBeUndefined();
});

test("a reachable server without a trusted address header warns that the rate limits are shared; one with it, or on localhost, doesn't", () => {
  const warned: string[] = [];
  const warn = console.warn;
  console.warn = (m: string) => void warned.push(m);
  try {
    quiet(() => {
      startAuthMode({ secret: SECRET, baseUrl: "https://track.example.com" }, []);
      startAuthMode({ secret: SECRET, baseUrl: "https://track.example.com", ipHeader: "x-forwarded-for" }, []);
      startAuthMode({ secret: SECRET, baseUrl: "http://localhost:3001" }, []);
    });
  } finally {
    console.warn = warn;
  }
  expect(warned.length).toBe(1);
  expect(warned[0]).toContain("TRACK_TRUSTED_IP_HEADER");
});
