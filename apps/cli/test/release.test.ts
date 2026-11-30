import { afterAll, beforeAll, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assetName, compareVersions, installRelease, latestTag, parseChecksums } from "../src/lib/release";

const sha = (s: string | Uint8Array) => createHash("sha256").update(s).digest("hex");

test("the release file is named for the machine, and an unsupported one says so", () => {
  expect(assetName("darwin", "arm64")).toBe("track-darwin-arm64");
  expect(assetName("darwin", "x64")).toBe("track-darwin-x64");
  expect(assetName("linux", "x64")).toBe("track-linux-x64");
  expect(assetName("linux", "arm64")).toBe("track-linux-arm64");
  expect(() => assetName("win32", "x64")).toThrow(/no prebuilt track/);
  expect(() => assetName("linux", "ia32")).toThrow(/no prebuilt track/);
});

test("checksums are read the way sha256sum writes them, binary-mode stars and bad lines included", () => {
  const a = "a".repeat(64);
  const b = "B".repeat(64);
  const sums = parseChecksums(
    `${a}  track-linux-x64\n${b} *track-darwin-arm64\nnot a checksum line\n${a.slice(1)}  short\n`,
  );
  expect(sums.get("track-linux-x64")).toBe(a);
  expect(sums.get("track-darwin-arm64")).toBe(b.toLowerCase());
  expect(sums.size).toBe(2);
});

test("versions compare as semver: numbers not text, a pre-release before its release", () => {
  expect(compareVersions("0.10.0", "0.9.0")).toBeGreaterThan(0);
  expect(compareVersions("v1.0.0", "1.0.0")).toBe(0);
  expect(compareVersions("0.3.0", "0.3.1")).toBeLessThan(0);
  expect(compareVersions("1.0.0-rc.1", "1.0.0")).toBeLessThan(0);
  expect(compareVersions("1.0.0", "1.0.0-rc.1")).toBeGreaterThan(0);
  expect(compareVersions("1.0.0-rc.2", "1.0.0-rc.10")).toBeLessThan(0);
  expect(compareVersions("1.0.0-alpha", "1.0.0-beta")).toBeLessThan(0);
  expect(() => compareVersions("latest", "1.0.0")).toThrow(/isn't a version/);
});

// ---- against a fake release server ----

const BINARY = new TextEncoder().encode("#!/bin/sh\necho fake-track 9.9.9\n");
let server: ReturnType<typeof Bun.serve>;
let base = "";
let tamper = false;
let omitSums = false;

beforeAll(() => {
  server = Bun.serve({
    port: 0,
    fetch(req) {
      const path = new URL(req.url).pathname;
      if (path === "/rel/latest") return new Response(null, { status: 302, headers: { location: "/rel/tag/v9.9.9" } });
      if (path === "/nolatest/latest") return new Response("nothing here", { status: 200 });
      if (path === "/rel/download/v9.9.9/track-linux-x64")
        return new Response(tamper ? new TextEncoder().encode("evil") : BINARY);
      if (path === "/rel/download/v9.9.9/SHA256SUMS")
        return new Response(omitSums ? `${sha("x")}  other\n` : `${sha(BINARY)}  track-linux-x64\n`);
      return new Response("nope", { status: 404 });
    },
  });
  base = `http://localhost:${server.port}/rel`;
});
afterAll(() => server.stop(true));

test("the latest release is found through the redirect", async () => {
  expect(await latestTag(base)).toBe("v9.9.9");
  await expect(latestTag(`http://localhost:${server.port}/nolatest`)).rejects.toThrow(/latest release/);
});

test("a verified download replaces the file, executable, without leaving the staging file behind", async () => {
  const dir = mkdtempSync(join(tmpdir(), "track-rel-"));
  const target = join(dir, "track");
  writeFileSync(target, "old");
  chmodSync(target, 0o755);
  tamper = false;
  omitSums = false;
  await installRelease({ tag: "v9.9.9", asset: "track-linux-x64", target, base });
  expect(new Uint8Array(readFileSync(target))).toEqual(BINARY);
  expect(existsSync(`${target}.new`)).toBe(false);
  expect(Bun.spawnSync([target]).stdout.toString()).toContain("fake-track 9.9.9");
});

test("a download that doesn't match its checksum, or isn't listed, or doesn't exist changes nothing", async () => {
  const dir = mkdtempSync(join(tmpdir(), "track-rel-"));
  const target = join(dir, "track");
  writeFileSync(target, "old");
  tamper = true;
  await expect(installRelease({ tag: "v9.9.9", asset: "track-linux-x64", target, base })).rejects.toThrow(/damaged/);
  tamper = false;
  omitSums = true;
  await expect(installRelease({ tag: "v9.9.9", asset: "track-linux-x64", target, base })).rejects.toThrow(
    /isn't listed/,
  );
  omitSums = false;
  await expect(installRelease({ tag: "v1.2.3", asset: "track-linux-x64", target, base })).rejects.toThrow(
    /Download failed/,
  );
  expect(readFileSync(target, "utf8")).toBe("old");
  expect(existsSync(`${target}.new`)).toBe(false);
});

test("a target that can't be written leaves no staging file and an error", async () => {
  tamper = false;
  omitSums = false;
  const target = join(tmpdir(), "track-no-such-dir", "track");
  await expect(installRelease({ tag: "v9.9.9", asset: "track-linux-x64", target, base })).rejects.toThrow();
});
