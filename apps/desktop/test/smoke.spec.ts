import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient, createProject, startEntry } from "@track/core";
import { useNodeSqlite } from "@track/db/node";
import { expect, test } from "vitest";

// Needs a display: skipped on a headless Linux without one (CI runs it under xvfb).
const headless = process.platform === "linux" && !process.env.DISPLAY;
const electron = (await import("electron")).default as unknown as string;

test.skipIf(headless)("the app starts, and its page shows the database through the IPC bridge", async () => {
  const dir = mkdtempSync(join(tmpdir(), "track-desktop-"));
  process.env.TRACK_DB = join(dir, "t.db");
  useNodeSqlite();
  // Written here, read by the app: two processes on one file.
  const client = createClient({ name: "Acme", code: "AC" });
  const project = createProject({ name: "Site", clientId: client.id });
  startEntry({ projectId: project.id, startedAt: new Date() });

  const child = spawn(electron, [join(import.meta.dirname, "..")], {
    env: { ...process.env, TRACK_SMOKE: "1", TRACK_DB: process.env.TRACK_DB },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let out = "";
  child.stdout.on("data", (d) => {
    out += d;
  });
  const killer = setTimeout(() => child.kill(), 45_000);
  await new Promise((resolve) => child.on("exit", resolve));
  clearTimeout(killer);
  // The SPA's dashboard, with the running timer read through the bridge.
  expect(out).toContain("Dashboard");
  expect(out).toContain("AC-1 Site");
});
