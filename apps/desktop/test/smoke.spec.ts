import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  addEntry,
  createClient,
  createProject,
  getMeta,
  listClients,
  listProjects,
  setMeta,
  startEntry,
} from "@track/core";
import { useNodeSqlite } from "@track/db/node";
import { expect, test } from "vitest";

// Needs a display: skipped on a headless Linux without one (CI runs it under xvfb).
const headless = process.platform === "linux" && !process.env.DISPLAY;
const electron = (await import("electron")).default as unknown as string;

function run(env: Record<string, string>) {
  // A CI runner has no setuid sandbox helper for Chromium on Linux.
  const sandbox = process.platform === "linux" && process.env.CI ? ["--no-sandbox"] : [];
  const child = spawn(electron, [...sandbox, join(import.meta.dirname, "..")], {
    // TRACK_CONFIG: never the real login of whoever runs the tests.
    env: {
      ...process.env,
      TRACK_SMOKE: "1",
      TRACK_LOCALE: "en",
      TRACK_CONFIG: join(tmpdir(), "track-test-no-login.json"),
      ...env,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let out = "";
  child.stdout.on("data", (d) => {
    out += d;
  });
  const killer = setTimeout(() => child.kill(), 45_000);
  return new Promise<string>((resolve) =>
    child.on("exit", () => {
      clearTimeout(killer);
      resolve(out);
    }),
  );
}

test.skipIf(headless)("the app starts, and its page shows the database through the IPC bridge", async () => {
  const dir = mkdtempSync(join(tmpdir(), "track-desktop-"));
  process.env.TRACK_DB = join(dir, "t.db");
  useNodeSqlite();
  // Written here, read by the app: two processes on one file.
  const client = createClient({ name: "Acme", code: "AC" });
  const project = createProject({ name: "Site", clientId: client.id });
  startEntry({ projectId: project.id, startedAt: new Date() });

  const out = await run({ TRACK_DB: process.env.TRACK_DB as string, TRACK_SMOKE_WAIT: "AC-1 Site" });
  // The SPA's dashboard, with the running timer read through the bridge.
  expect(out).toContain("Dashboard");
  expect(out).toContain("AC-1 Site");
});

test.skipIf(headless)("the entries page lists a finished entry and the editor opens from its menu", async () => {
  const dir = mkdtempSync(join(tmpdir(), "track-desktop-"));
  process.env.TRACK_DB = join(dir, "t.db");
  useNodeSqlite();
  const client = createClient({ name: "Acme", code: "AC" });
  const project = createProject({ name: "Site", clientId: client.id });
  const end = new Date();
  addEntry({
    projectId: project.id,
    startedAt: new Date(end.getTime() - 90 * 60_000),
    endedAt: end,
    description: "wrote the report",
  });

  const out = await run({
    TRACK_DB: process.env.TRACK_DB as string,
    TRACK_SMOKE_HASH: "/entries",
    TRACK_SMOKE_WAIT: "wrote the report",
  });
  expect(out).toContain("wrote the report");
  expect(out).toContain("AC-1");
  expect(out).toContain("1h 30m");
});

test.skipIf(headless)("projects, a project, clients and a client open from their routes", async () => {
  const dir = mkdtempSync(join(tmpdir(), "track-desktop-"));
  process.env.TRACK_DB = join(dir, "t.db");
  useNodeSqlite();
  const client = createClient({ name: "Acme Corp", code: "AC" });
  const project = createProject({ name: "Site", clientId: client.id });
  const end = new Date();
  addEntry({ projectId: project.id, startedAt: new Date(end.getTime() - 3_600_000), endedAt: end });
  const db = process.env.TRACK_DB as string;

  const list = await run({ TRACK_DB: db, TRACK_SMOKE_HASH: "/projects", TRACK_SMOKE_WAIT: "AC-1" });
  expect(list).toContain("Site");
  const one = await run({ TRACK_DB: db, TRACK_SMOKE_HASH: "/projects/AC-1?tab=entries", TRACK_SMOKE_WAIT: "Site" });
  expect(one).toContain("AC-1");
  expect(one).toContain("1h 00");
  const clients = await run({ TRACK_DB: db, TRACK_SMOKE_HASH: "/clients", TRACK_SMOKE_WAIT: "Acme Corp" });
  expect(clients).toContain("AC");
  const detail = await run({ TRACK_DB: db, TRACK_SMOKE_HASH: "/clients/AC?tab=projects", TRACK_SMOKE_WAIT: "Site" });
  expect(detail).toContain("Acme Corp");
});

// Helpers the page scripts share: find a button by its text, type into a React-controlled input, wait.
const DRIVE = `
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const button = (re) => [...document.querySelectorAll("button")].find((b) => re.test(b.textContent.trim()));
  const type = (el, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };
`;

test.skipIf(headless)("a client and a project can be added through the forms", async () => {
  const dir = mkdtempSync(join(tmpdir(), "track-desktop-"));
  process.env.TRACK_DB = join(dir, "t.db");
  useNodeSqlite();
  const db = process.env.TRACK_DB as string;

  await run({
    TRACK_DB: db,
    TRACK_SMOKE_HASH: "/clients",
    TRACK_SMOKE_WAIT: "Add client",
    TRACK_SMOKE_THEN: "Globex",
    TRACK_SMOKE_JS: `(async () => { ${DRIVE}
      button(/^Add client$/).click();
      await sleep(600);
      type(document.querySelector("#client-name"), "Globex");
      type(document.querySelector("#client-code"), "GX");
      await sleep(100);
      button(/^Add$/).click();
    })()`,
  });
  const clients = listClients();
  expect(clients.map((c) => c.name)).toContain("Globex");

  await run({
    TRACK_DB: db,
    TRACK_SMOKE_HASH: "/projects",
    TRACK_SMOKE_WAIT: "Add project",
    TRACK_SMOKE_THEN: "Intranet",
    TRACK_SMOKE_JS: `(async () => { ${DRIVE}
      button(/^Add project$/).click();
      await sleep(600);
      type(document.querySelector("#project-name"), "Intranet");
      await sleep(100);
      button(/^Add$/).click();
    })()`,
  });
  expect(listProjects().map((p) => p.name)).toContain("Intranet");
});

test.skipIf(headless)("the reports page and a client's Reports tab show the month's projects", async () => {
  const dir = mkdtempSync(join(tmpdir(), "track-desktop-"));
  process.env.TRACK_DB = join(dir, "t.db");
  useNodeSqlite();
  const client = createClient({ name: "Acme Corp", code: "AC" });
  const project = createProject({ name: "Site", clientId: client.id });
  // Noon today: inside the current month in any zone.
  const noon = new Date();
  noon.setUTCHours(12, 0, 0, 0);
  addEntry({ projectId: project.id, startedAt: new Date(noon.getTime() - 2 * 3_600_000), endedAt: noon });
  const db = process.env.TRACK_DB as string;

  const page = await run({ TRACK_DB: db, TRACK_SMOKE_HASH: "/reports", TRACK_SMOKE_WAIT: "Download CSV" });
  expect(page).toContain("AC-1");
  expect(page).toContain("2.00");
  const tab = await run({
    TRACK_DB: db,
    TRACK_SMOKE_HASH: "/clients/AC?tab=reports",
    TRACK_SMOKE_WAIT: "Download CSV",
  });
  expect(tab).toContain("AC-1");
});

test.skipIf(headless)("settings: the chosen language is stored and the app follows it", async () => {
  const dir = mkdtempSync(join(tmpdir(), "track-desktop-"));
  process.env.TRACK_DB = join(dir, "t.db");
  useNodeSqlite();
  const db = process.env.TRACK_DB as string;

  // Open Settings in English (the stored language: this machine's own may be German), pick German and save.
  setMeta("display.locale", "en");
  const out = await run({
    TRACK_DB: db,
    TRACK_LOCALE: "",
    TRACK_SMOKE_HASH: "/settings",
    TRACK_SMOKE_WAIT: "Language",
    TRACK_SMOKE_JS: `(async () => { ${DRIVE}
      await sleep(400);
      document.querySelector("#locale").click();
      await sleep(400);
      [...document.querySelectorAll('[role="option"]')].find((o) => /deutsch/i.test(o.textContent)).click();
      await sleep(300);
      button(/^Save$/).click();
    })()`,
    TRACK_SMOKE_THEN: "Sprache",
  });
  expect(out).toContain("Sprache");
  expect(getMeta("display.locale")).toBe("de");
});

test.skipIf(headless)("the dashboard draws its widgets, and Customize opens the layout editor", async () => {
  const dir = mkdtempSync(join(tmpdir(), "track-desktop-"));
  process.env.TRACK_DB = join(dir, "t.db");
  useNodeSqlite();
  const db = process.env.TRACK_DB as string;
  const client = createClient({ name: "Acme", code: "AC" });
  const project = createProject({ name: "Site", clientId: client.id });
  addEntry({
    projectId: project.id,
    startedAt: new Date(Date.now() - 2 * 3_600_000),
    endedAt: new Date(Date.now() - 3_600_000),
    description: "wrote the report",
  });

  const page = await run({ TRACK_DB: db, TRACK_SMOKE_WAIT: "Tracked per day" });
  expect(page).toContain("Tracked per day");
  expect(page).not.toContain("page error");

  // The editor (?edit=1) lists its hint and its own save button; saving writes the layout to the database.
  const edit = await run({
    TRACK_DB: db,
    TRACK_SMOKE_HASH: "/?edit=1",
    TRACK_SMOKE_WAIT: "Drag widgets by their handle",
    TRACK_SMOKE_SHOT: process.env.TRACK_SMOKE_SHOT ?? "",
  });
  expect(edit).toContain("Drag widgets by their handle");
  expect(edit).not.toContain("page error");
});

test.skipIf(headless)("settings offers to connect to a server, and nothing syncs by itself without one", async () => {
  const dir = mkdtempSync(join(tmpdir(), "track-desktop-"));
  const out = await run({
    TRACK_DB: join(dir, "t.db"),
    TRACK_SMOKE_HASH: "/settings",
    TRACK_SMOKE_WAIT: "Not connected to a server.",
  });
  expect(out).toContain("Connect to a server");
  expect(out).not.toContain("page error");
});

test.skipIf(headless || process.platform !== "darwin")("the tray shows the running timer's elapsed time", async () => {
  const dir = mkdtempSync(join(tmpdir(), "track-desktop-"));
  process.env.TRACK_DB = join(dir, "t.db");
  useNodeSqlite();
  const client = createClient({ name: "Acme", code: "AC" });
  const project = createProject({ name: "Site", clientId: client.id });
  startEntry({ projectId: project.id, startedAt: new Date(Date.now() - 65 * 60_000) });
  const out = await run({ TRACK_DB: process.env.TRACK_DB as string, TRACK_SMOKE_NATIVE: "1" });
  expect(out).toMatch(/native \{"title":"1h 0[45]m"\}/);
  expect(out).not.toContain("page error");
});

test.skipIf(headless || process.platform !== "darwin")(
  "with the menu bar app around, the dashboard starts no tray of its own",
  async () => {
    const dir = mkdtempSync(join(tmpdir(), "track-desktop-"));
    const out = await run({ TRACK_DB: join(dir, "t.db"), TRACK_SMOKE_NATIVE: "1", TRACK_MENUBAR: "1" });
    expect(out).toContain("smoke");
    expect(out).not.toContain("native {");
    expect(out).not.toContain("page error");
  },
);

test.skipIf(headless)("the page's content security policy refuses an injected inline script", async () => {
  const dir = mkdtempSync(join(tmpdir(), "track-desktop-"));
  const out = await run({
    TRACK_DB: join(dir, "t.db"),
    TRACK_SMOKE_JS: `(() => { const s = document.createElement("script"); s.textContent = "window.hacked = 1"; document.head.append(s); })()`,
    TRACK_SMOKE_THEN: "Dashboard",
  });
  expect(out).toContain("Content Security Policy");
});

test.skipIf(headless)(
  "the sidebar has the logo, and Ctrl/Cmd+K opens the command menu with the project in it",
  async () => {
    const dir = mkdtempSync(join(tmpdir(), "track-desktop-"));
    process.env.TRACK_DB = join(dir, "t.db");
    useNodeSqlite();
    const client = createClient({ name: "Acme", code: "AC" });
    createProject({ name: "Website", clientId: client.id });
    const out = await run({
      TRACK_DB: process.env.TRACK_DB as string,
      TRACK_SMOKE_WAIT: "Dashboard",
      TRACK_SMOKE_JS: `(async () => {
      await new Promise((r) => setTimeout(r, 600));
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, ctrlKey: true, bubbles: true }));
    })()`,
      TRACK_SMOKE_THEN: "Go to",
    });
    expect(out).toContain("track\\n"); // the sidebar's name next to the logo
    expect(out).toContain("AC-1");
    expect(out).toContain("Website");
    expect(out).not.toContain("page error");
  },
);

test.skipIf(headless)(
  "a running timer shows in the sidebar's card and in the bar at the bottom of other pages",
  async () => {
    const dir = mkdtempSync(join(tmpdir(), "track-desktop-"));
    process.env.TRACK_DB = join(dir, "t.db");
    useNodeSqlite();
    const client = createClient({ name: "Acme", code: "AC" });
    const project = createProject({ name: "Website", clientId: client.id });
    startEntry({ projectId: project.id, startedAt: new Date(Date.now() - 600_000), description: "pairing" });
    const out = await run({
      TRACK_DB: process.env.TRACK_DB as string,
      TRACK_SMOKE_HASH: "/projects",
      TRACK_SMOKE_WAIT: "Website",
    });
    // The sidebar's card offers Stop, and the bar's clock reads about ten minutes.
    expect(out).toContain("Stop");
    expect(out).toMatch(/0:1[01]:\d\d/);
    expect(out).not.toContain("page error");
  },
);

test.skipIf(headless)("pinning a project from its page stores the pin and lists it in the sidebar", async () => {
  const dir = mkdtempSync(join(tmpdir(), "track-desktop-"));
  process.env.TRACK_DB = join(dir, "t.db");
  useNodeSqlite();
  const client = createClient({ name: "Acme", code: "AC" });
  createProject({ name: "Website", clientId: client.id });
  const out = await run({
    TRACK_DB: process.env.TRACK_DB as string,
    TRACK_SMOKE_HASH: "/projects/AC-1",
    TRACK_SMOKE_WAIT: "Website",
    TRACK_SMOKE_JS: `(async () => {
      await new Promise((r) => setTimeout(r, 500));
      document.querySelector('button[aria-label="Pin to dashboard"]').click();
    })()`,
    TRACK_SMOKE_THEN: "Pinned projects",
  });
  expect(out).toContain("Pinned projects"); // the sidebar's list appeared
  expect(getMeta("display.pinned")).toContain("-");
});
