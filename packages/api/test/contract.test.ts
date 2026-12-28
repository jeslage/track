import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ApiError } from "@track/shared/api-error";
import { defaultLayout } from "@track/shared/dashboard-layout";
import { createRpcClient } from "@track/shared/rpc-client";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { LOCAL_ACTOR } = await import("@track/core");
const { createLocalApi } = await import("../src/local");
const { createRpcHandler } = await import("../src/rpc");
type TrackApi = import("../src/methods").TrackApi;

// A fixed clock (a Tuesday), so periods and "today" are the same in every run.
const now = () => new Date("2026-03-10T12:00:00.000Z");
const ctx = { actor: LOCAL_ACTOR, zone: "Europe/Berlin", locale: "en", now };

const handler = createRpcHandler(() => ctx);
const unauthorized = createRpcHandler(() => undefined);
// HTTP without a network: the client's fetch goes straight into the handler.
const over = (h: (r: Request) => Promise<Response>) =>
  createRpcClient<TrackApi>("http://track.test", {
    fetch: ((url: string, init: RequestInit) => h(new Request(url, init))) as typeof fetch,
  });

const transports: [string, TrackApi][] = [
  ["local", createLocalApi(ctx)],
  ["http", over(handler)],
];

const failure = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) return e;
    throw e;
  }
  throw new Error("expected the call to fail");
};

for (const [name, api] of transports) {
  const tag = name === "local" ? "L" : "H";

  test(`${name}: a mistake rejects with the code and params of its rule`, async () => {
    const error = await failure(api.timer.start({ project: "Nope", description: "" }));
    expect(error).toBeInstanceOf(ApiError);
    expect([error.code, error.params]).toEqual(["timer.noProject", { ref: "Nope" }]);
    expect(error.message).toBe("No project 'Nope'.");
  });

  test(`${name}: an invalid input rejects with field errors, and the rule is not run`, async () => {
    const error = await failure(api.entries.add({ project: "", description: "", start: "", end: "" }));
    expect(Object.keys(error.fieldErrors ?? {}).length).toBeGreaterThan(0);
  });

  test(`${name}: create, track and read back`, async () => {
    const client = await api.clients.create({
      name: `Acme ${tag}`,
      code: `A${tag}`,
      color: "",
      notes: "",
      currency: "",
      rate: "",
      properties: [],
    });
    expect(client.slug).toBe(`A${tag}`);
    const created = await api.projects.create({
      name: "Site",
      client: (await api.clients.choices()).find((c) => c.code === `A${tag}`)?.id ?? "",
      planned: "",
      rate: "",
      billable: true,
      properties: [],
      notes: "",
    });
    expect(created.key).toBe(`A${tag}-1`);

    const added = await api.entries.add({
      project: created.key,
      description: "build",
      start: "2026-03-10T09:00",
      end: "2026-03-10T11:30",
    });
    expect(added.durationMs).toBe(150 * 60_000);

    const tree = await api.clients.tree();
    expect(tree.find((c) => c.code === `A${tag}`)?.projects[0]).toMatchObject({ key: created.key, entries: 1 });

    const week = await api.stats.period({ range: "week", date: "2026-03-10" });
    expect(week.totalMs).toBeGreaterThanOrEqual(150 * 60_000);
    expect(week.days.find((d) => d.today)?.ms).toBeGreaterThanOrEqual(150 * 60_000);

    const detail = await api.projects.detail({ key: created.key, range: "month", date: "2026-03-10" });
    expect(detail?.entries.rows.map((e) => e.description)).toEqual(["build"]);
    expect(await api.projects.detail({ key: "ZZ-9", range: "week" })).toBeNull();

    // The report of that month, and its CSV file named for the client.
    const report = await api.report.get({ client: `A${tag}`, month: "2026-03" });
    expect(report?.totalMs).toBe(150 * 60_000);
    const file = await api.report.csv({ client: `A${tag}`, month: "2026-03" });
    expect(file?.filename).toBe(`track-A${tag}-2026-03.csv`);
    expect(file?.csv).toContain("build");
    expect(await api.report.csv({ client: "NOPE", month: "2026-03" })).toBeNull();
  });
}

test("preferences: settings are stored, read back and reset, and pins follow the project", async () => {
  const [[, local], [, http]] = transports as [[string, TrackApi], [string, TrackApi]];
  for (const api of [local, http]) {
    await api.preferences.setLocale({ locale: "de" });
    await api.preferences.setTheme({ theme: "default" });
    expect(await api.preferences.get()).toMatchObject({ locale: "de", theme: "default", dashboard: null });
    await api.preferences.setLocale({ locale: "" });
    expect((await api.preferences.get()).locale).toBe("");

    await api.dashboard.save(defaultLayout());
    expect((await api.preferences.get()).dashboard).not.toBeNull();
    await api.dashboard.reset();
    expect((await api.preferences.get()).dashboard).toBeNull();
  }
  const choices = await local.projects.trackable();
  const id = (await local.projects.list())[0]?.id as string;
  expect(choices.length).toBeGreaterThan(0);
  expect(await local.pins.toggle({ projectId: id })).toEqual({ pinned: true });
  expect((await http.preferences.get()).pinned).toEqual([id]);
  expect(await http.pins.toggle({ projectId: id })).toEqual({ pinned: false });
  const refused = await failure(local.pins.toggle({ projectId: "nope" }));
  expect(refused.code).toBe("pin.noProject");
});

test("both transports answer the same (JSON-equal) for the same state", async () => {
  const [[, local], [, http]] = transports as [[string, TrackApi], [string, TrackApi]];
  expect(await http.clients.tree()).toEqual(JSON.parse(JSON.stringify(await local.clients.tree())));
  expect(await http.entries.list()).toEqual(JSON.parse(JSON.stringify(await local.entries.list())));
  const input = { range: "week", date: "2026-03-10" } as const;
  expect(await http.schedule.get(input)).toEqual(JSON.parse(JSON.stringify(await local.schedule.get(input))));
});

test("http: no person is 401, an unknown method 404, another verb 405, a body that is not JSON 400", async () => {
  const status = async (h: (r: Request) => Promise<Response>, path: string, init?: RequestInit) =>
    (await h(new Request(`http://track.test/api/rpc/${path}`, init))).status;
  expect(await status(unauthorized, "clients.tree", { method: "POST" })).toBe(401);
  expect(await status(handler, "clients.nothing", { method: "POST" })).toBe(404);
  expect(await status(handler, "clients.tree", { method: "GET" })).toBe(405);
  expect(await status(handler, "clients.tree", { method: "POST", body: "{nope" })).toBe(400);
  const error = await failure(over(unauthorized).clients.tree());
  expect(error.status).toBe(401);
});
