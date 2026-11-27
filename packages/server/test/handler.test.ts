import { afterAll, beforeEach, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { useBunSqlite } = await import("@track/db/bun");
const core = await import("@track/core");
const { createSyncHandler } = await import("../src/handler");
const { serverConfigFromEnv } = await import("../src/config");
const { PROTOCOL_HEADER, PROTOCOL_VERSION } = await import("@track/sync");

useBunSqlite();
core.useSyncRole({ kind: "server", userId: "owner", orgId: null });
afterAll(() => core.useSyncRole({ kind: "client" }));

const TOKEN = "0123456789abcdef0123456789abcdef";
let changes = 0;
const handle = createSyncHandler({ token: TOKEN, userId: "owner", orgId: null }, { onChange: () => changes++ });
beforeEach(() => {
  changes = 0;
});

type Init = { method?: string; token?: string | null; protocol?: string | null; body?: unknown; rawBody?: string };
function call(path: string, init: Init = {}) {
  const headers: Record<string, string> = {};
  if (init.token !== null) headers.authorization = `Bearer ${init.token ?? TOKEN}`;
  if (init.protocol !== null) headers[PROTOCOL_HEADER] = init.protocol ?? String(PROTOCOL_VERSION);
  const body = init.rawBody ?? (init.body === undefined ? undefined : JSON.stringify(init.body));
  return handle(new Request(`http://localhost${path}`, { method: init.method ?? "GET", headers, body }));
}
// biome-ignore lint/suspicious/noExplicitAny: parsed answers, asserted field by field
const read = async (r: Response) => (await r.json()) as Record<string, any>;

const at = (m: number) => new Date(Date.UTC(2026, 0, 1, 9, m)).toISOString();
const project = (over: Record<string, unknown> = {}) => ({
  id: "p1",
  clientId: null,
  name: "Site",
  number: 1,
  slug: null,
  color: null,
  tags: [],
  archived: null,
  plannedMinutes: null,
  createdAt: at(0),
  updatedAt: at(0),
  deletedAt: null,
  orgId: null,
  serverSeq: null,
  ...over,
});
const entry = (over: Record<string, unknown> = {}) => ({
  id: "e1",
  projectId: "p1",
  description: null,
  startedAt: at(0),
  endedAt: at(30),
  branch: null,
  tags: [],
  source: "cli",
  userId: null,
  orgId: null,
  createdAt: at(0),
  updatedAt: at(30),
  deletedAt: null,
  serverSeq: null,
  ...over,
});

test("every route needs the token, and a wrong one is refused", async () => {
  for (const [path, method] of [
    ["/api/v1/me", "GET"],
    ["/api/v1/sync/pull", "GET"],
    ["/api/v1/sync/push", "POST"],
    ["/api/v1/sync/catalog", "POST"],
  ] as const) {
    const missing = await call(path, { method, token: null });
    expect([missing.status, (await read(missing)).code]).toEqual([401, "unauthorized"]);
    expect((await call(path, { method, token: "wrong-token" })).status).toBe(401);
    expect((await call(path, { method, token: `${TOKEN}x` })).status).toBe(401);
  }
});

test("the protocol header is required and must match", async () => {
  expect((await call("/api/v1/me", { protocol: null })).status).toBe(400);
  expect((await call("/api/v1/me", { protocol: "junk" })).status).toBe(400);
  const newer = await call("/api/v1/me", { protocol: String(PROTOCOL_VERSION + 1) });
  expect([newer.status, (await read(newer)).code]).toEqual([426, "server_too_old"]);
});

test("me says who you are and which server this is", async () => {
  const r = await call("/api/v1/me");
  const me = await read(r);
  expect([r.status, me.protocol, me.userId, me.orgId]).toEqual([200, PROTOCOL_VERSION, "owner", null]);
  expect((await read(await call("/api/v1/me"))).serverId).toBe(me.serverId);
});

test("unknown paths and wrong methods", async () => {
  expect((await call("/api/v1/nope")).status).toBe(404);
  expect((await call("/api/v1/sync/pull", { method: "POST" })).status).toBe(405);
  expect((await call("/api/v1/sync/push")).status).toBe(405);
  expect((await call("/api/v1/me/")).status).toBe(200); // a trailing slash is fine
});

test("a client's whole round trip: catalog, push, pull", async () => {
  const catalog = await call("/api/v1/sync/catalog", {
    method: "POST",
    body: { protocol: PROTOCOL_VERSION, clients: [], projects: [project()] },
  });
  expect(catalog.status).toBe(200);
  const projectRow = (await read(catalog)).projects[0].row;
  expect([projectRow.id, projectRow.number, projectRow.serverSeq > 0]).toEqual(["p1", 1, true]);
  expect(changes).toBe(1);

  const push = await call("/api/v1/sync/push", {
    method: "POST",
    body: { protocol: PROTOCOL_VERSION, entries: [entry()] },
  });
  const result = (await read(push)).results[0];
  expect([push.status, result.status, result.row.userId]).toEqual([200, "accepted", "owner"]);
  expect(changes).toBe(2);

  const pull = await read(await call("/api/v1/sync/pull?since=0&limit=10"));
  expect(pull.changes.map((c: { table: string }) => c.table)).toEqual(["project", "entry"]);
  expect([pull.hasMore, pull.nextSince]).toEqual([false, result.row.serverSeq]);
  expect(changes).toBe(2); // reading changes nothing
});

test("a rejected push doesn't count as a change", async () => {
  const push = await call("/api/v1/sync/push", {
    method: "POST",
    body: { protocol: PROTOCOL_VERSION, entries: [entry({ id: "orphan", projectId: "nowhere" })] },
  });
  expect((await read(push)).results[0]).toMatchObject({ status: "rejected", reason: "missing_parent" });
  expect(changes).toBe(0);
});

test("bad input is a 400 that says what is wrong", async () => {
  const pull = (q: string) => call(`/api/v1/sync/pull${q}`);
  expect((await pull("?since=-1")).status).toBe(400);
  expect((await pull("?since=abc")).status).toBe(400);
  expect((await pull("?limit=0")).status).toBe(400);
  expect((await pull("?since=0&limit=100000")).status).toBe(200); // clamped, not refused

  const notJson = await call("/api/v1/sync/push", { method: "POST", rawBody: "{nope" });
  expect([notJson.status, (await read(notJson)).error]).toEqual([400, "The body isn't valid JSON."]);

  const invalid = await call("/api/v1/sync/push", {
    method: "POST",
    body: { protocol: 1, entries: [entry({ startedAt: "yesterday" })] },
  });
  expect(invalid.status).toBe(400);
  expect((await read(invalid)).error).toContain("entries.0.startedAt");

  const clientsOnly = await call("/api/v1/sync/push", { method: "POST", body: { protocol: 1, entries: [project()] } });
  expect(clientsOnly.status).toBe(400); // projects don't go through push

  // a body with no content-length that is bigger than allowed is cut off while it is being read
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < 7; i++) controller.enqueue(new Uint8Array(1024 * 1024).fill(32));
      controller.close();
    },
  });
  const streamed = await handle(
    new Request("http://localhost/api/v1/sync/push", {
      method: "POST",
      headers: { authorization: `Bearer ${TOKEN}`, [PROTOCOL_HEADER]: String(PROTOCOL_VERSION) },
      body: stream,
      duplex: "half",
    } as RequestInit),
  );
  expect(streamed.status).toBe(413);

  const huge = await call("/api/v1/sync/push", {
    method: "POST",
    rawBody: JSON.stringify({ pad: "x".repeat(6 * 1024 * 1024) }),
  });
  expect(huge.status).toBe(413);
});

test("an unexpected failure is a 500 that leaks nothing", async () => {
  core.useSyncRole({ kind: "client" }); // makes the core refuse: not a server
  const quiet = console.error;
  console.error = () => {};
  try {
    const r = await call("/api/v1/sync/pull");
    expect(r.status).toBe(500);
    const body = await read(r);
    expect(body).toEqual({ error: "The server couldn't handle that request.", code: "server_error" });
  } finally {
    console.error = quiet;
    core.useSyncRole({ kind: "server", userId: "owner", orgId: null });
  }
});

test("the config needs a long enough token and has defaults", () => {
  expect(serverConfigFromEnv({})).toBeUndefined();
  expect(() => serverConfigFromEnv({ TRACK_SERVER_TOKEN: "short" })).toThrow("too short");
  expect(serverConfigFromEnv({ TRACK_SERVER_TOKEN: TOKEN })).toEqual({ token: TOKEN, userId: "owner", orgId: null });
  expect(
    serverConfigFromEnv({ TRACK_SERVER_TOKEN: ` ${TOKEN} `, TRACK_SERVER_USER: "me", TRACK_SERVER_ORG: "team" }),
  ).toEqual({
    token: TOKEN,
    userId: "me",
    orgId: "team",
  });
});

test("a function authenticator decides per request who is calling, and users stay apart", async () => {
  const actors: Record<string, { userId: string; orgId: null; label: string }> = {
    "token-a": { userId: "user-a", orgId: null, label: "a@example.com" },
    "token-b": { userId: "user-b", orgId: null, label: "b@example.com" },
  };
  const multi = createSyncHandler(
    (request) => actors[request.headers.get("authorization")?.replace("Bearer ", "") ?? ""],
  );
  const as = (token: string | null, path: string, body?: unknown) =>
    multi(
      new Request(`http://localhost${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          [PROTOCOL_HEADER]: String(PROTOCOL_VERSION),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );

  expect((await as(null, "/api/v1/me")).status).toBe(401);
  expect((await as("token-x", "/api/v1/me")).status).toBe(401);
  expect(await read(await as("token-a", "/api/v1/me"))).toMatchObject({ userId: "user-a", label: "a@example.com" });
  expect(await read(await as("token-b", "/api/v1/me"))).toMatchObject({ userId: "user-b", label: "b@example.com" });

  // both push an entry on the same project
  await as("token-a", "/api/v1/sync/catalog", {
    protocol: 1,
    clients: [],
    projects: [project({ id: "shared-project", name: "Shared" })],
  });
  const pushA = await read(
    await as("token-a", "/api/v1/sync/push", { protocol: 1, entries: [entry({ id: "entry-a" })] }),
  );
  expect(pushA.results[0].row.userId).toBe("user-a");
  const pushB = await read(
    await as("token-b", "/api/v1/sync/push", { protocol: 1, entries: [entry({ id: "entry-b" })] }),
  );
  expect(pushB.results[0].row.userId).toBe("user-b");

  const idsOf = async (token: string) =>
    (await read(await as(token, "/api/v1/sync/pull?since=0"))).changes
      .filter((c: { table: string }) => c.table === "entry")
      .map((c: { row: { id: string } }) => c.row.id);
  expect(await idsOf("token-a")).toEqual(["entry-a"]);
  expect(await idsOf("token-b")).toEqual(["entry-b"]);

  // B can't overwrite A's entry by pushing the same id
  const hijack = await read(
    await as("token-b", "/api/v1/sync/push", {
      protocol: 1,
      entries: [entry({ id: "entry-a", description: "taken over", updatedAt: at(190) })],
    }),
  );
  expect(hijack.results[0]).toMatchObject({ status: "rejected", reason: "forbidden" });
});
