import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "track-link-"));
process.env.TRACK_CONFIG = join(dir, "nested", "server.json");
const { isInsecure, normalizeUrl, readLink, removeLink, writeLink } = await import("../src/lib/server-link");
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test("addresses are normalized, and anything else is refused", () => {
  expect(normalizeUrl(" https://track.example.com/ ")).toBe("https://track.example.com");
  expect(normalizeUrl("http://localhost:3100")).toBe("http://localhost:3100");
  expect(normalizeUrl("https://example.com/track/")).toBe("https://example.com/track"); // behind a path prefix
  expect(() => normalizeUrl("track.example.com")).toThrow("web address");
  expect(() => normalizeUrl("ftp://example.com")).toThrow("web address");
  expect(() => normalizeUrl("")).toThrow("web address");
});

test("the link is stored where only you can read it, and removed on logout", () => {
  expect(readLink()).toBeUndefined();
  writeLink({ url: "https://track.example.com", token: "secret-token-value" });
  expect(readLink()).toEqual({ url: "https://track.example.com", token: "secret-token-value" });
  expect(statSync(process.env.TRACK_CONFIG as string).mode & 0o777).toBe(0o600);
  expect(statSync(join(dir, "nested")).mode & 0o777).toBe(0o700);

  writeLink({ url: "https://other.example.com", token: "another-secret" }); // replaces it, rights stay tight
  expect(readLink()?.url).toBe("https://other.example.com");
  expect(statSync(process.env.TRACK_CONFIG as string).mode & 0o777).toBe(0o600);

  expect(removeLink()).toBe(true);
  expect(removeLink()).toBe(false);
  expect(readLink()).toBeUndefined();
});

test("a damaged file says what to do", async () => {
  await Bun.write(process.env.TRACK_CONFIG as string, "{nope");
  expect(() => readLink()).toThrow("track login");
  await Bun.write(process.env.TRACK_CONFIG as string, JSON.stringify({ url: 5 }));
  expect(() => readLink()).toThrow("damaged");
});

test("only an http address that isn't this machine is called insecure", () => {
  expect(isInsecure("http://track.example.com")).toBe(true);
  expect(isInsecure("http://192.168.1.10:3000")).toBe(true);
  expect(isInsecure("https://track.example.com")).toBe(false);
  expect(isInsecure("http://localhost:3001")).toBe(false);
  expect(isInsecure("http://127.0.0.1:3001")).toBe(false);
});
