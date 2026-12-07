import { beforeAll, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "track-cli-"));
// TRACK_CONFIG too: without it the CLI reads the real ~/.config/track/server.json and would sync with that server.
const env = {
  ...process.env,
  TRACK_DB: join(dir, "t.db"),
  TRACK_CONFIG: join(dir, "server.json"),
  TRACK_AUTO_SYNC: "0",
  TRACK_MIN_SECONDS: "0",
  NO_COLOR: "1",
};
const entry = join(import.meta.dir, "../src/index.ts");

// biome-ignore lint/suspicious/noExplicitAny: parsed CLI output, asserted field by field
type Json = any;

/** Runs the real CLI against the temp db; stdout is parsed as one JSON value. */
async function track(...args: string[]) {
  const p = Bun.spawn(["bun", "run", entry, ...args], {
    env,
    cwd: dir,
    stdout: "pipe",
    stderr: "pipe",
    stdin: "ignore",
  });
  const [out, code] = await Promise.all([new Response(p.stdout).text(), p.exited]);
  let json: Json = null as unknown as Json; // commands without --json print text
  try {
    json = JSON.parse(out) as Json;
  } catch {}
  return { code, json, out };
}

beforeAll(async () => {
  for (const name of ["Alpha", "Beta"]) {
    const p = Bun.spawn(["bun", "run", entry, "project", "add", name, "--no-link", "-y"], {
      env,
      cwd: dir,
      stdout: "pipe",
      stderr: "pipe",
      stdin: "ignore",
    });
    expect(await p.exited).toBe(0);
  }
});

test("status --json always has running (null when idle) and todayMs", async () => {
  const { code, json } = await track("status", "--json");
  expect(code).toBe(0);
  expect(json).toEqual({
    running: null,
    todayMs: 0,
    sync: { linked: false, lastSyncedAt: null, pending: 0, authFailed: false, mode: "online" },
    profile: null,
    server: null,
  });
});

test("start --json needs -p and prints only JSON errors otherwise", async () => {
  const noProject = await track("start", "--json");
  expect(noProject.code).toBe(1);
  expect(noProject.json.error).toContain("-p");
  const unknown = await track("start", "--json", "-p", "Nope");
  expect(unknown.code).toBe(1);
  expect(unknown.json.error).toContain("Unknown project");
});

test("start, refuse a second start, switch, stop", async () => {
  const started = await track("start", "--json", "-p", "Alpha", "doing things");
  expect(started.code).toBe(0);
  expect(started.json.running.project).toBe("Alpha");
  expect(started.json.running.description).toBe("doing things");
  expect(started.json.stopped).toBeUndefined();

  const again = await track("start", "--json", "-p", "Beta");
  expect(again.code).toBe(1);
  expect(again.json.error).toContain("Already tracking");
  expect((await track("status", "--json")).json.running.project).toBe("Alpha");

  const switched = await track("switch", "--json", "-p", "Beta");
  expect(switched.code).toBe(0);
  expect(switched.json.running.project).toBe("Beta");
  expect(switched.json.stopped).toMatchObject({ project: "Alpha", discarded: false });

  const stopped = await track("stop", "--json");
  expect(stopped.code).toBe(0);
  expect(stopped.json.running).toBeNull();
  expect(stopped.json.stopped.project).toBe("Beta");

  const nothing = await track("stop", "--json");
  expect(nothing.code).toBe(1);
  expect(nothing.json.error).toContain("Nothing is being tracked");
});

test("stop --at validates the time", async () => {
  await track("start", "--json", "-p", "Alpha", "--at", "5m ago");
  const bad = await track("stop", "--json", "--at", "banana");
  expect(bad.code).toBe(1);
  expect(bad.json.error).toContain("Can't read time");
  const future = await track("stop", "--json", "--at", "2099-01-01T00:00:00Z");
  expect(future.code).toBe(1);
  const ok = await track("stop", "--json", "--at", "1m ago");
  expect(ok.code).toBe(0);
  expect(ok.json.stopped.durationMs).toBeGreaterThan(3 * 60_000);
});

test("project list --json is most recently tracked first", async () => {
  const { code, json } = await track("project", "list", "--json");
  expect(code).toBe(0);
  expect(json.map((p: { name: string }) => p.name)).toEqual(["Beta", "Alpha"]); // by start time: Alpha's last start was backdated 5m, Beta started after
  expect(json[0]).toMatchObject({
    key: expect.stringMatching(/^INT-\d+$/),
    client: null,
    archived: false,
    plannedMinutes: null,
  });
});

test("project edit --planned sets and clears the budget", async () => {
  const set = await track("project", "edit", "Alpha", "--planned", "7:30");
  expect(set.code).toBe(0);
  const listed = await track("project", "list", "--json");
  expect(listed.json.find((p: { name: string }) => p.name === "Alpha").plannedMinutes).toBe(450);
  const bad = await track("project", "edit", "Alpha", "--planned", "lots");
  expect(bad.code).toBe(1);
  await track("project", "edit", "Alpha", "--planned", "");
  const cleared = await track("project", "list", "--json");
  expect(cleared.json.find((p: { name: string }) => p.name === "Alpha").plannedMinutes).toBeNull();
});

test("rates: a client's currency and rate, a project's override, and billable, all through the CLI", async () => {
  const find = async (name: string) =>
    (await track("project", "list", "--json")).json.find((p: { name: string }) => p.name === name);
  // a project rate needs a client with a currency
  expect((await track("project", "edit", "Alpha", "--rate", "120")).code).toBe(1);
  expect((await track("client", "add", "Rated", "--rate", "90", "--code", "RT")).code).toBe(1); // no currency
  expect((await track("client", "add", "Rated", "--currency", "EUR", "--rate", "90", "--code", "RT")).code).toBe(0);
  expect((await track("project", "edit", "Alpha", "--client", "Rated", "--rate", "120")).code).toBe(0);
  expect(await find("Alpha")).toMatchObject({ rateCents: 12000, currency: "EUR", billable: true });
  expect((await track("project", "edit", "Alpha", "--non-billable")).code).toBe(0);
  expect((await find("Alpha")).billable).toBe(false);
  expect((await track("project", "edit", "Alpha", "--billable", "--rate", "")).code).toBe(0);
  expect(await find("Alpha")).toMatchObject({ rateCents: null, billable: true });
  expect((await track("project", "edit", "Alpha", "--rate", "lots")).code).toBe(1);
  expect((await track("client", "edit", "Rated", "--rate", "")).code).toBe(0);
});

test("properties: set, replace, remove and reject through the CLI", async () => {
  const find = async (name: string) =>
    (await track("project", "list", "--json")).json.find((p: { name: string }) => p.name === name);
  expect(
    (await track("project", "edit", "Beta", "--prop", "ticket=PRJ-1", "--prop", "docs=https://x.io/a?b=c")).code,
  ).toBe(0);
  expect((await find("Beta")).properties).toEqual([
    { key: "ticket", value: "PRJ-1" },
    { key: "docs", value: "https://x.io/a?b=c" },
  ]);
  // the same key (any case) is replaced, not added
  expect((await track("project", "edit", "Beta", "--prop", "Ticket=PRJ-2")).code).toBe(0);
  expect((await find("Beta")).properties[0]).toEqual({ key: "Ticket", value: "PRJ-2" });
  expect((await track("project", "edit", "Beta", "--unprop", "docs")).code).toBe(0);
  expect((await find("Beta")).properties).toEqual([{ key: "Ticket", value: "PRJ-2" }]);
  expect((await track("project", "edit", "Beta", "--prop", "nokey")).code).toBe(1);
  expect((await track("client", "add", "Linked", "--code", "LK", "--prop", "crm=4711")).code).toBe(0);
  expect((await track("client", "edit", "Linked", "--unprop", "crm")).code).toBe(0);
});

test("notes: set on a project and a client, listed in the json, cleared with an empty value", async () => {
  const find = async (name: string) =>
    (await track("project", "list", "--json")).json.find((p: { name: string }) => p.name === name);
  expect((await find("Beta")).notes).toBeNull();
  expect((await track("project", "edit", "Beta", "--notes", "**Call** first\n- one\n- two")).code).toBe(0);
  expect((await find("Beta")).notes).toBe("**Call** first\n- one\n- two");
  expect((await track("project", "edit", "Beta", "--notes", "")).code).toBe(0);
  expect((await find("Beta")).notes).toBeNull();
  expect((await track("client", "add", "Noted", "--code", "NT", "--notes", "_hi_")).code).toBe(0);
  expect((await track("client", "edit", "Noted", "--notes", "")).code).toBe(0);
  expect((await track("project", "edit", "Beta", "--notes", "x".repeat(10_001))).code).toBe(1);
});
