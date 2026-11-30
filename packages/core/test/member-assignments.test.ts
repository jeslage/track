import { afterAll, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { clientMembers, entries, getDb, member, organization, projectMembers, projects, user } = await import(
  "@track/db"
);
const { eq } = await import("drizzle-orm");
const { assignClient, assignmentsOf, assignProject, clientTeam, projectTeam, setAssignments } = await import(
  "../src/assignments"
);
const { permissionsForRole } = await import("../src/roles");
const { pullChanges, coreActorOf } = await import("../src/sync-server");
const { createClient } = await import("../src/clients");
const { createProject } = await import("../src/projects");
const { insertRow, useSyncRole } = await import("../src/store");
type SyncActor = import("@track/sync").SyncActor;
type Role = import("../src/pure").Role;

const ORG = "org-ma";
useSyncRole({ kind: "server", userId: "owner", orgId: ORG });
afterAll(() => useSyncRole({ kind: "client" }));

const db = getDb();
db.insert(organization).values({ id: ORG, name: "track", slug: "track", createdAt: new Date() }).run();
const people: Record<string, Role> = { owner: "owner", adam: "admin", pat: "member", ann: "member" };
for (const [id, role] of Object.entries(people)) {
  db.insert(user)
    .values({ id, name: id, email: `${id}@x.io`, createdAt: new Date(), updatedAt: new Date() })
    .run();
  db.insert(member)
    .values({ id: `m-${id}`, organizationId: ORG, userId: id, role, createdAt: new Date() })
    .run();
}

function sync(id: string): SyncActor {
  const role = people[id] as Role;
  const rows = db.select().from(projectMembers).where(eq(projectMembers.userId, id)).all();
  const crows = db.select().from(clientMembers).where(eq(clientMembers.userId, id)).all();
  const ledClients = crows.filter((r) => r.role === "lead").map((r) => r.clientId);
  const via = db
    .select()
    .from(projects)
    .all()
    .filter((p) => p.clientId && crows.some((r) => r.clientId === p.clientId));
  return {
    userId: id,
    orgId: ORG,
    role,
    scope: {
      permissions: [...permissionsForRole(role)],
      projects:
        role === "owner" || role === "admin" ? "all" : [...rows.map((r) => r.projectId), ...via.map((p) => p.id)],
      led: [
        ...rows.filter((r) => r.role === "lead").map((r) => r.projectId),
        ...via.filter((p) => p.clientId && ledClients.includes(p.clientId)).map((p) => p.id),
      ],
      clients: crows.map((r) => r.clientId),
      ledClients,
    },
  };
}
const act = (id: string) => coreActorOf(sync(id));
const owner = act("owner");
const names = (id: string, since = 0) =>
  pullChanges(sync(id), since, 500).changes.map((c) =>
    c.table === "entry" ? `entry:${c.row.projectId}` : `${c.table}:${(c.row as { name: string }).name}`,
  );

const A = createClient({ name: "Alpha", code: "AL" }, owner);
const B = createClient({ name: "Beta", code: "BE" }, owner);
const C = createClient({ name: "Gamma", code: "GA" }, owner);
const a1 = createProject({ name: "A one", clientId: A.id }, owner);
const b1 = createProject({ name: "B one", clientId: B.id }, owner);
const b2 = createProject({ name: "B two", clientId: B.id }, owner);
const rows = () => assignmentsOf("ann", owner);

test("one change applies clients and projects together: add, change role, remove", () => {
  const first = setAssignments(
    "ann",
    { clients: { [A.id]: "member", [C.id]: "lead" }, projects: { [b1.id]: "lead" } },
    owner,
  );
  expect(first).toEqual({ added: 3, changed: 0, removed: 0 });
  const byId = (x: { clientId: string }, y: { clientId: string }) => x.clientId.localeCompare(y.clientId);
  const expected: { clientId: string; role: "lead" | "member" }[] = [
    { clientId: A.id, role: "member" },
    { clientId: C.id, role: "lead" },
  ];
  expect(rows().clients.sort(byId)).toEqual(expected.sort(byId));
  expect(rows().projects).toEqual([{ projectId: b1.id, role: "lead" }]);

  const second = setAssignments(
    "ann",
    { clients: { [A.id]: "lead", [C.id]: null }, projects: { [b1.id]: "member" } },
    owner,
  );
  expect(second).toEqual({ added: 0, changed: 2, removed: 1 });
  expect(rows().clients).toEqual([{ clientId: A.id, role: "lead" }]);
  expect(rows().projects).toEqual([{ projectId: b1.id, role: "member" }]);
  // doing it again changes nothing
  expect(setAssignments("ann", { clients: { [A.id]: "lead" }, projects: { [b1.id]: "member" } }, owner)).toEqual({
    added: 0,
    changed: 0,
    removed: 0,
  });
  setAssignments("ann", { clients: { [A.id]: null }, projects: { [b1.id]: null } }, owner);
  expect([rows().clients, rows().projects]).toEqual([[], []]);
});

test("a bad row changes nothing at all", () => {
  const before = JSON.stringify(rows());
  expect(() => setAssignments("ann", { clients: { [A.id]: "member" }, projects: { nope: "member" } }, owner)).toThrow(
    /doesn't exist/,
  );
  expect(() => setAssignments("ann", { clients: { nope: "member", [A.id]: "member" } }, owner)).toThrow(
    /doesn't exist/,
  );
  expect(() => setAssignments("ghost", { clients: { [A.id]: "member" } }, owner)).toThrow(/isn't a member/);
  expect(JSON.stringify(rows())).toBe(before);
});

test("owners and admins can't be assigned: they reach everything", () => {
  expect(() => setAssignments("adam", { clients: { [A.id]: "member" } }, owner)).toThrow(/reach everything/);
  expect(() => setAssignments("owner", { clients: { [A.id]: "member" } }, owner)).toThrow(/reach everything/);
});

test("a project under a client the person works for gets no row of its own", () => {
  setAssignments("ann", { clients: { [B.id]: "member" } }, owner);
  expect(() => setAssignments("ann", { projects: { [b2.id]: "lead" } }, owner)).toThrow(/already covered/);
  // dropping the client in the same change makes the project row fine
  setAssignments("ann", { clients: { [B.id]: null }, projects: { [b2.id]: "lead" } }, owner);
  expect(rows().projects).toEqual([{ projectId: b2.id, role: "lead" }]);
  setAssignments("ann", { projects: { [b2.id]: null } }, owner);
});

test("the project Team card refuses a project the person's client already covers", () => {
  setAssignments("ann", { clients: { [B.id]: "member" } }, owner);
  expect(() => assignProject(b2.id, "ann", "member", owner)).toThrow(/already covered/);
  expect(rows().projects).toEqual([]);
  setAssignments("ann", { clients: { [B.id]: null } }, owner);
});

test("only the organization-wide right may use it: a client lead, a project lead and a member are refused", () => {
  assignClient(A.id, "pat", "lead", owner);
  assignProject(b1.id, "ann", "lead", owner);
  for (const who of ["pat", "ann"])
    expect(() => setAssignments("ann", { clients: { [A.id]: "member" } }, act(who)), who).toThrow(/permission/);
  expect(() => assignmentsOf("ann", act("pat"))).toThrow(/permission/);
  expect(clientTeam(A.id).map((t) => t.userId)).toEqual(["pat"]);
  setAssignments("ann", { projects: { [b1.id]: null } }, owner);
  expect(projectTeam(b1.id)).toEqual([]);
});

test("new rows reach the person's devices though their cursor is past them, in one go", () => {
  insertRow(
    entries,
    { projectId: a1.id, startedAt: "2026-01-01T09:00:00Z", endedAt: "2026-01-01T10:00:00Z", userId: "ann" },
    undefined,
    owner,
  );
  const seen = pullChanges(sync("owner"), 0, 500).nextSince;
  expect(names("ann", seen)).toEqual([]);
  setAssignments("ann", { clients: { [A.id]: "member", [C.id]: "member" }, projects: { [b1.id]: "member" } }, owner);
  expect(names("ann", seen).sort()).toEqual(
    ["client:Alpha", "client:Beta", "client:Gamma", "project:A one", "project:B one", `entry:${a1.id}`].sort(),
  );
});

test("removing keeps what was tracked and the other kind of assignment", () => {
  const entriesBefore = db.select().from(entries).all().length;
  setAssignments("ann", { clients: { [A.id]: null } }, owner);
  expect(rows().projects).toEqual([{ projectId: b1.id, role: "member" }]);
  expect(db.select().from(entries).all().length).toBe(entriesBefore);
});
