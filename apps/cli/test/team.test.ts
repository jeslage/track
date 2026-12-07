import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A team on one server, through the real CLI: an owner, a project owner and a member, each a device. The browser's
// part (sign up, invitations, approving a login) is done with the endpoints and the auth package, as the dashboard
// would; this test process plays the dashboard for assignments (it writes to the server's database as the server).

const dir = mkdtempSync(join(tmpdir(), "track-team-"));
const serverDb = join(dir, "server.db");
process.env.TRACK_DB = serverDb; // this process's own database handle is the server's
const cli = join(import.meta.dir, "../src/index.ts");
const serve = join(import.meta.dir, "../../../packages/server/src/serve.ts");
const SECRET = "0123456789abcdef0123456789abcdef-secret";
const PASSWORD = "correct horse battery";

const { useBunSqlite } = await import("@track/db/bun");
const core = await import("@track/core");
const auth = await import("@track/auth");
useBunSqlite();

// biome-ignore lint/suspicious/noExplicitAny: parsed output, asserted field by field
type Json = any;
type Result = { code: number; out: string; json: Json };

let server: Bun.Subprocess<"ignore", "pipe", "pipe">;
let base = "";

beforeAll(async () => {
  const probe = Bun.serve({ port: 0, fetch: () => new Response("") });
  const port = probe.port;
  await probe.stop(true);
  base = `http://localhost:${port}`;
  server = Bun.spawn(["bun", serve], {
    env: {
      ...process.env,
      TRACK_DB: serverDb,
      BETTER_AUTH_SECRET: SECRET,
      BETTER_AUTH_URL: base,
      TRACK_DEVICE_INTERVAL: "1s",
      PORT: String(port),
    },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const first = await server.stdout.getReader().read();
  expect(new TextDecoder().decode(first.value)).toContain("(accounts)");
});
afterAll(() => {
  server.kill();
  core.useSyncRole({ kind: "client" });
  rmSync(dir, { recursive: true, force: true });
});

const api = (cookie: string, path: string, init: { json?: unknown; headers?: Record<string, string> } = {}) =>
  fetch(`${base}/api/auth${path}`, {
    method: init.json === undefined ? "GET" : "POST",
    headers: {
      origin: base,
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
      ...(init.headers ?? {}),
    },
    body: init.json === undefined ? undefined : JSON.stringify(init.json),
  });
const cookieOf = (r: Response) =>
  r.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

/** A machine with its own database and config, driven through the real CLI. */
function device(name: string, cookie: () => string) {
  const env = {
    ...process.env,
    TRACK_DB: join(dir, `${name}.db`),
    TRACK_CONFIG: join(dir, `${name}.json`),
    TRACK_MIN_SECONDS: "0",
    TRACK_AUTO_SYNC: "0",
    TRACK_NO_BROWSER: "1",
    NO_COLOR: "1",
  };
  const run = async (...args: string[]): Promise<Result> => {
    const p = Bun.spawn(["bun", "run", cli, ...args], {
      env,
      cwd: dir,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(p.stdout).text(),
      new Response(p.stderr).text(),
      p.exited,
    ]);
    let json: Json = null;
    try {
      json = JSON.parse(stdout);
    } catch {}
    return { code, out: stdout + stderr, json };
  };
  /** `track login`, with this person approving the code in their browser. */
  const login = async (as: string = cookie()): Promise<Result> => {
    const p = Bun.spawn(["bun", "run", cli, "login", base, "-y"], {
      env,
      cwd: dir,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    });
    const reader = p.stdout.getReader();
    let text = "";
    let userCode = "";
    while (!userCode) {
      const { value, done } = await reader.read();
      if (done) break;
      text += new TextDecoder().decode(value);
      // biome-ignore lint/suspicious/noControlCharactersInRegex: strips the colors clack adds
      userCode = text.replace(/\x1b\[[0-9;]*m/g, "").match(/code\s+([A-Z0-9]{8})/)?.[1] ?? "";
    }
    if (userCode) {
      await api(as, `/device?user_code=${userCode}`);
      await api(as, "/device/approve", { json: { userCode } });
    }
    let rest = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      rest += new TextDecoder().decode(value);
    }
    const [stderr, code] = await Promise.all([new Response(p.stderr).text(), p.exited]);
    return { code, out: text + rest + stderr, json: null };
  };
  return Object.assign(run, { login });
}

const cookies: Record<string, string> = {};
const O = device("owner", () => cookies.owner as string);
const P = device("pat", () => cookies.pat as string);
const A = device("ann", () => cookies.ann as string);

let ownerActor: import("@track/core").Actor;
let site: { id: string };
let other: { id: string };

test("an owner and two invited people sign up, and each gets a device", async () => {
  const signUp = await api("", "/sign-up/email", { json: { name: "Owner", email: "owner@x.io", password: PASSWORD } });
  expect(signUp.status).toBe(200);
  cookies.owner = cookieOf(signUp);
  const ownerId = auth.ownerId() as string;
  const orgId = auth.ensureOrganization(ownerId);
  core.useSyncRole({ kind: "server", userId: ownerId, orgId }); // this process writes as the dashboard would
  ownerActor = auth.actorFor(ownerId) as import("@track/core").Actor;

  for (const [who, role] of [
    ["pat", "member"],
    ["ann", "member"],
  ] as const) {
    const invitation = auth.createInvitation({ email: `${who}@x.io`, role }, ownerActor);
    const joined = await api("", "/sign-up/email", {
      json: { name: who, email: `${who}@x.io`, password: PASSWORD },
      headers: { "x-track-invitation": invitation.id },
    });
    expect(joined.status).toBe(200);
    cookies[who] = cookieOf(joined);
  }

  const acme = core.createClient({ name: "Acme", code: "AC" }, ownerActor);
  site = core.createProject({ name: "Site", clientId: acme.id }, ownerActor);
  other = core.createProject({ name: "Other", clientId: acme.id }, ownerActor);

  for (const d of [O, P, A]) expect((await d.login()).code).toBe(0);
  const names = async (d: typeof O) =>
    ((await d("project", "list", "--json")).json as Json[]).map((p) => p.name).sort();
  expect(await names(O)).toEqual(["Other", "Site"]);
  expect(await names(A)).toEqual([]); // nothing until they are assigned
  expect((await A("whoami", "--json")).json).toMatchObject({ loggedIn: true, role: "member" });
  expect((await A("whoami")).out).toContain("role: Member");
}, 30_000); // three sign-ups (password hashing) and three device logins: more than bun's 5 s on a slow CI runner

test("a member can't create clients or projects from the terminal", async () => {
  const project = await A("project", "add", "Mine", "--no-link", "-y");
  expect(project.code).toBe(1);
  expect(project.out).toContain("permission to create projects");
  const client = await A("client", "add", "Mine Inc", "-y");
  expect(client.code).toBe(1);
  expect(client.out).toContain("permission");
  expect(((await A("project", "list", "--json")).json as Json[]).length).toBe(0);
});

test("assigning delivers the project to the member's device, and they can track on it", async () => {
  core.assignProject(
    site.id,
    auth.membershipOf(auth.listMembers().find((m) => m.email === "ann@x.io")?.userId as string)?.userId as string,
    "member",
    ownerActor,
  );
  expect((await A("sync", "--json")).code).toBe(0);
  expect(((await A("project", "list", "--json")).json as Json[]).map((p) => p.name)).toEqual(["Site"]);

  expect((await O("sync", "--json")).code).toBe(0); // the owner is up to date before the member tracks anything
  expect((await A("start", "--json", "-p", "Site", "work")).code).toBe(0);
  expect((await A("stop", "--json")).code).toBe(0);
  const pushed = await A("sync", "--json");
  expect(pushed.code).toBe(0);
  expect(pushed.json.pushed.accepted).toBe(1);
  expect(core.entriesBetween(new Date(0), new Date(Date.now() + 1e9), ownerActor).length).toBe(1); // it is on the server
  // ...but never on the owner's device: a device holds one person's time
  const ownersSync = await O("sync", "--json");
  expect(ownersSync.code).toBe(0);
  expect(ownersSync.json.pulled.applied).toBe(0);
});

test("a project owner creates projects only for clients they lead, and leads what they create", async () => {
  // not for a client they only work on, nor without one
  const acme = core.listClients(ownerActor).find((c) => c.code === "AC") as { id: string };
  const patId = auth.listMembers().find((m) => m.email === "pat@x.io")?.userId as string;
  core.assignProject(other.id, patId, "member", ownerActor);
  expect((await P("sync", "--json")).code).toBe(0);
  const viaMembership = await P("project", "add", "Sneaky", "-c", "Acme", "--no-link", "-y");
  expect(viaMembership.code).toBe(1);
  expect(viaMembership.out).toContain("clients you lead");
  const clientless = await P("project", "add", "Sneaky", "--no-link", "-y");
  expect(clientless.code).toBe(1);
  expect(clientless.out).toContain("clients you lead");

  // once an admin makes them lead of the client, the device learns it on its next sync
  core.assignClient(acme.id, patId, "lead", ownerActor);
  expect((await P("sync", "--json")).code).toBe(0);
  const added = await P("project", "add", "Pats", "-c", "Acme", "--no-link", "-y");
  expect(added.code).toBe(0);
  expect((await P("sync", "--json")).code).toBe(0);
  const serverProject = core.listProjects(true).find((p) => p.name === "Pats");
  expect(serverProject?.orgId).toBeTruthy();
  const team = core.projectTeam((serverProject as { id: string }).id);
  expect(team).toEqual([{ userId: expect.any(String), role: "lead" }]);
  // the client they can't create, the project owner can't either
  const client = await P("client", "add", "Pats Inc", "-y");
  expect(client.code).toBe(1);
});

test("a member taken off a project keeps the history but can't track on it", async () => {
  const annId = auth.listMembers().find((m) => m.email === "ann@x.io")?.userId as string;
  core.unassignProject(site.id, annId, ownerActor);
  expect((await A("sync", "--json")).code).toBe(0); // the device learns what it may do
  const refused = await A("start", "--json", "-p", "Site", "again");
  expect(refused.code).toBe(1);
  expect(refused.json.error).toContain("aren't on");
  expect(((await A("project", "list", "--json")).json as Json[]).map((p) => p.name)).toEqual(["Site"]); // history stays
  expect(other.id).not.toBe(site.id);
});

test("a database stays with its account, and a removed member's device is cut off", async () => {
  const wrong = await O.login(cookies.pat);
  expect(wrong.code).toBe(1);
  expect(wrong.out).toContain("different account");
  expect((await O("sync", "--json")).code).toBe(0); // the owner's own login is untouched

  const annId = auth.listMembers().find((m) => m.email === "ann@x.io")?.userId as string;
  auth.removeMember(annId, ownerActor);
  const cut = await A("sync", "--json");
  expect(cut.code).toBe(1);
  expect(cut.json.error).toContain("track login");
});

test("after a logout the device is under nobody's rules any more", async () => {
  expect((await A("project", "add", "Still refused", "--no-link", "-y")).code).toBe(1); // still a member by its cache
  expect((await A("logout")).code).toBe(0);
  expect((await A("project", "add", "Mine again", "--no-link", "-y")).code).toBe(0);
});
