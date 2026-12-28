import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServerApp, createWebHandler } from "../src";

const dir = mkdtempSync(join(tmpdir(), "track-web-"));
mkdirSync(join(dir, "assets"));
writeFileSync(join(dir, "index.html"), "<!doctype html><title>track</title>");
writeFileSync(join(dir, "assets", "app-abc123.js"), "console.log(1)");
writeFileSync(join(dir, "favicon.svg"), "<svg/>");
writeFileSync(join(dirname(dir), "secret.txt"), "nope");

import { dirname } from "node:path";

const app = createServerApp({
  sync: () => new Response("sync", { status: 401 }),
  rpc: () => new Response("rpc"),
  web: createWebHandler(dir),
});
const get = (path: string, init?: RequestInit) => app.fetch(new Request(`http://localhost${path}`, init));

test("every page path gets index.html with the security headers", async () => {
  for (const path of ["/", "/login", "/invite/abc", "/reset-password?token=x", "/projects/AC-1"]) {
    const r = await get(path);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("text/html");
    expect(r.headers.get("cache-control")).toBe("no-cache");
    expect(r.headers.get("referrer-policy")).toBe("no-referrer");
    expect(r.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(await r.text()).toContain("<title>track</title>");
  }
});

test("assets keep their type; hashed ones are cached for good; a missing one is a 404, not HTML", async () => {
  const js = await get("/assets/app-abc123.js");
  expect(js.headers.get("content-type")).toContain("text/javascript");
  expect(js.headers.get("cache-control")).toContain("immutable");
  expect((await get("/favicon.svg")).headers.get("cache-control")).toBe("no-cache");
  expect((await get("/assets/missing.js")).status).toBe(404);
});

test("it cannot be walked out of its folder", async () => {
  for (const path of ["/../secret.txt", "/%2e%2e/secret.txt", "/..%2fsecret.txt", "/assets/%2e%2e/%2e%2e/secret.txt"]) {
    const r = await get(path);
    expect(await r.text()).not.toContain("nope");
  }
});

test("the API paths are never answered by the pages", async () => {
  expect((await get("/api/v1/me")).status).toBe(401); // the sync API's own answer
  expect(await (await get("/api/nothing")).text()).toBe("sync");
  expect(await (await app.fetch(new Request("http://localhost/api/rpc/x", { method: "POST" }))).text()).toBe("rpc");
});

test("only GET and HEAD, and HEAD has no body", async () => {
  expect((await get("/login", { method: "HEAD" })).status).toBe(200);
  expect(await (await get("/login", { method: "HEAD" })).text()).toBe("");
  // A POST outside /api goes to the sync handler, as before.
  expect((await get("/login", { method: "POST" })).status).toBe(401);
});
