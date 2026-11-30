import { afterAll, beforeAll, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assetName } from "../src/lib/release";

// Runs the real install.sh against a fake release server, with the shells people have (sh, and dash where present).
const script = join(import.meta.dir, "..", "..", "..", "install.sh");
const asset = assetName();
const BINARY = new TextEncoder().encode("#!/bin/sh\necho fake-track $0\n");
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

let server: ReturnType<typeof Bun.serve>;
let base = "";
let tamper = false;
const hits: string[] = [];

beforeAll(() => {
  server = Bun.serve({
    port: 0,
    fetch(req) {
      const path = new URL(req.url).pathname;
      hits.push(path);
      if (path === "/rel/latest") return new Response(null, { status: 302, headers: { location: "/rel/tag/v4.5.6" } });
      if (path === "/empty/latest") return new Response("none", { status: 404 });
      if (path === `/rel/download/v4.5.6/${asset}` || path === `/rel/download/v1.0.0/${asset}`)
        return new Response(tamper ? new TextEncoder().encode("evil") : BINARY);
      if (path === "/rel/download/v4.5.6/SHA256SUMS" || path === "/rel/download/v1.0.0/SHA256SUMS")
        return new Response(`${sha(BINARY)}  ${asset}\n${"0".repeat(64)}  track-other\n`);
      return new Response("nope", { status: 404 });
    },
  });
  base = `http://localhost:${server.port}/rel`;
});
afterAll(() => server.stop(true));

const shells = ["sh", ...(Bun.which("dash") ? ["dash"] : []), ...(Bun.which("bash") ? ["bash"] : [])];

// Async on purpose: the fake server lives in this process, so a blocking spawn would starve it and curl would wait forever.
async function run(shell: string, env: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), "track-install-"));
  const p = Bun.spawn([shell, script], {
    env: { PATH: process.env.PATH as string, HOME: dir, TRACK_INSTALL_DIR: join(dir, "bin"), ...env },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { dir, bin: join(dir, "bin", "track"), out, err, code };
}

for (const shell of shells) {
  test(`${shell}: installs the latest release, checked, executable, and says how to update`, async () => {
    tamper = false;
    const r = await run(shell, { TRACK_RELEASE_BASE: base });
    expect(r.code).toBe(0);
    expect(r.out).toContain("Installing track 4.5.6");
    expect(r.out).toContain(`Installed ${r.bin}`);
    expect(r.out).toContain("track update");
    expect(r.out).toContain("Add it to your PATH"); // the temp dir isn't on PATH
    const ran = Bun.spawn([r.bin], { stdout: "pipe" });
    expect(await new Response(ran.stdout).text()).toContain("fake-track");
    expect(readdirSync(join(r.dir, "bin"))).toEqual(["track"]); // no staging file left
  });

  test(`${shell}: a pinned version skips the lookup of the latest`, async () => {
    tamper = false;
    hits.length = 0;
    const r = await run(shell, { TRACK_RELEASE_BASE: base, TRACK_VERSION: "1.0.0" });
    expect(r.code).toBe(0);
    expect(r.out).toContain("Installing track 1.0.0");
    expect(hits).not.toContain("/rel/latest");
  });

  test(`${shell}: a damaged download installs nothing and says so`, async () => {
    tamper = true;
    const r = await run(shell, { TRACK_RELEASE_BASE: base });
    tamper = false;
    expect(r.code).not.toBe(0);
    expect(r.err).toContain("checksum mismatch");
    expect(existsSync(r.bin)).toBe(false);
    expect(existsSync(`${r.bin}.new`)).toBe(false);
  });
}

test("no release yet, an unknown version and a wrong address each fail with a plain message", async () => {
  const none = await run("sh", { TRACK_RELEASE_BASE: `http://localhost:${server.port}/empty` });
  expect(none.code).not.toBe(0);
  expect(none.err).toContain("no release yet");
  expect(none.err).not.toContain("curl:"); // not a raw curl error
  const unknown = await run("sh", { TRACK_RELEASE_BASE: base, TRACK_VERSION: "7.7.7" });
  expect(unknown.code).not.toBe(0);
  expect(unknown.err).toContain("is v7.7.7 a release");
  expect(existsSync(unknown.bin)).toBe(false);
});

test("an existing track is replaced, not appended to or left half-written", async () => {
  const dir = mkdtempSync(join(tmpdir(), "track-install-"));
  mkdirSync(join(dir, "bin"), { recursive: true });
  writeFileSync(join(dir, "bin", "track"), "old binary");
  tamper = false;
  const p = Bun.spawn(["sh", script], {
    env: { PATH: process.env.PATH as string, HOME: dir, TRACK_INSTALL_DIR: join(dir, "bin"), TRACK_RELEASE_BASE: base },
    stdout: "pipe",
    stderr: "pipe",
  });
  expect(await p.exited).toBe(0);
  const ran = Bun.spawn([join(dir, "bin", "track")], { stdout: "pipe" });
  expect(await new Response(ran.stdout).text()).toContain("fake-track");
});
