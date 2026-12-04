import { afterAll, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { clientMembers, entries, getDb, member, organization, projectMembers, projects, user } = await import(
  "@track/db"
);
const { eq } = await import("drizzle-orm");
const { assignClient, assignProject, clientTeam, projectTeam, unassignClient, unassignProject } = await import(
  "../src/assignments"
);
const { can, canCreateProject } = await import("../src/actor");
const { permissionsForRole } = await import("../src/roles");
const { pullChanges, pushCatalog } = await import("../src/sync-server");
const { coreActorOf } = await import("../src/sync-server");
const { createClient, listClients, removeClient } = await import("../src/clients");
const { createProject, mergeProjects, updateProject } = await import("../src/projects");
const { insertRow, useSyncRole } = await import("../src/store");
type SyncActor = import("@track/sync").SyncActor;
type ProjectRow = import("@track/sync").ProjectRow;
type Role = import("../src/pure").Role;

const ORG = "org-cm";
useSyncRole({ kind: "server", userId: "owner", orgId: ORG });
afterAll(() => useSyncRole({ kind: "client" }));

const db = getDb();
db.insert(organization).values({ id: ORG, name: "track", slug: "track", createdAt: new Date() }).run();
const people: Record<string, Role> = {
  owner: "owner",
  pat: "member",
  lea: "member",
  ann: "member",
  bob: "member",
};
for (const [id, role] of Object.entries(people)) {
  db.insert(user)
    .values({ id, name: id, email: `${id}@x.io`, createdAt: new Date(), updatedAt: new Date() })
    .run();
  db.insert(member)
    .values({ id: `m-${id}`, organizationId: ORG, userId: id, role, createdAt: new Date() })
    .run();
}

/** What the server resolves per request (the auth package does the same with `actorFor`). */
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
const pull = (id: string, since = 0) => pullChanges(sync(id), since, 500);
const names = (r: ReturnType<typeof pull>) =>
  r.changes.map((c) =>
    c.table === "entry" ? `entry:${c.row.projectId}` : `${c.table}:${(c.row as { name: string }).name}`,
  );

const A = createClient({ name: "Alpha", code: "AL" }, owner);
const B = createClient({ name: "Beta", code: "BE" }, owner);
const a1 = createProject({ name: "A one", clientId: A.id }, owner);
const b1 = createProject({ name: "B one", clientId: B.id }, owner);

test("the reported case: someone who only works on projects of two clients can't create under them", () => {
  assignProject(a1.id, "pat", "member", owner);
  assignProject(b1.id, "pat", "member", owner);
  expect(() => createProject({ name: "Sneaky A", clientId: A.id }, act("pat"))).toThrow(/except for clients you lead/);
  expect(() => createProject({ name: "Sneaky B", clientId: B.id }, act("pat"))).toThrow(/clients you lead/);
  expect(() => createProject({ name: "Sneaky internal" }, act("pat"))).toThrow(/clients you lead/);

  // leading the client opens that client, and only that one
  assignClient(A.id, "pat", "lead", owner);
  const made = createProject({ name: "Legit A", clientId: A.id }, act("pat"));
  expect(made.clientId).toBe(A.id);
  expect(() => createProject({ name: "Still B", clientId: B.id }, act("pat"))).toThrow(/clients you lead/);
  expect(() => createProject({ name: "Still internal" }, act("pat"))).toThrow(/clients you lead/);
});

test("canCreateProject: the org-wide right, or leading that client; membership alone is nothing", () => {
  expect(canCreateProject(act("owner"), B.id)).toBe(true);
  expect(canCreateProject(act("owner"), null)).toBe(true);
  expect(canCreateProject(act("pat"), A.id)).toBe(true);
  expect(canCreateProject(act("pat"), B.id)).toBe(false);
  // leading a client is what allows it, whatever the person's role: lea leads A now
  assignClient(A.id, "lea", "lead", owner);
  expect(canCreateProject(act("lea"), A.id)).toBe(true);
  expect(canCreateProject(act("lea"), B.id)).toBe(false);
  expect(createProject({ name: "Lea's", clientId: A.id }, act("lea")).clientId).toBe(A.id);
  unassignClient(A.id, "lea", owner);
});

test("moving a project under another client needs the right to create there", () => {
  const mine = createProject({ name: "Pat moves", clientId: A.id }, act("pat"));
  expect(() => updateProject(mine.id, { clientId: B.id }, act("pat"))).toThrow(/clients you lead/);
  expect(() => updateProject(mine.id, { clientId: null }, act("pat"))).toThrow(/clients you lead/);
  assignClient(B.id, "pat", "lead", owner);
  expect(updateProject(mine.id, { clientId: B.id }, act("pat")).clientId).toBe(B.id);
  unassignClient(B.id, "pat", owner);
});

test("a client member sees every project of the client, later ones too; a project-only member sees just theirs", () => {
  assignClient(A.id, "ann", "member", owner);
  assignProject(b1.id, "bob", "member", owner);
  const later = createProject({ name: "A later", clientId: A.id }, owner);
  const b2 = createProject({ name: "B two", clientId: B.id }, owner);

  const ids = (id: string) =>
    new Set(
      pull(id)
        .changes.filter((c) => c.table === "project")
        .map((c) => c.row.id),
    );
  expect(ids("ann").has(a1.id) && ids("ann").has(later.id)).toBe(true);
  expect(ids("ann").has(b1.id)).toBe(false);
  expect(ids("bob").has(b1.id)).toBe(true);
  expect(ids("bob").has(b2.id)).toBe(false);
  expect(listClients(act("ann")).map((c) => c.name)).toEqual(["Alpha"]);
  expect(listClients(act("bob")).map((c) => c.name)).toEqual(["Beta"]);
});

test("a client lead edits, assigns and reads everyone's entries on every project of the client; a member doesn't", () => {
  const later = db.select().from(projects).where(eq(projects.name, "A later")).get() as { id: string };
  const pat = act("pat");
  const ann = act("ann");
  for (const permission of ["project:update", "project:assign", "entry:read-all"] as const) {
    expect(can(pat, permission, { projectId: later.id }), `pat ${permission}`).toBe(true);
    expect(can(ann, permission, { projectId: later.id }), `ann ${permission}`).toBe(false);
  }
  // the lead's reach stops at the client
  expect(can(pat, "project:update", { projectId: b1.id })).toBe(false);
  expect(can(pat, "project:assign", { clientId: A.id })).toBe(true);
  expect(can(pat, "project:assign", { clientId: B.id })).toBe(false);
});

test("assigning a client sends it, its projects and the person's entries again, though the cursor is past them", () => {
  const C = createClient({ name: "Gamma", code: "GA" }, owner);
  const c1 = createProject({ name: "G one", clientId: C.id }, owner);
  insertRow(
    entries,
    { projectId: c1.id, startedAt: "2026-01-01T09:00:00Z", endedAt: "2026-01-01T10:00:00Z", userId: "bob" },
    undefined,
    owner,
  );
  const seen = pull("owner").nextSince;
  expect(names(pull("bob", seen))).toEqual([]);
  assignClient(C.id, "bob", "member", owner);
  expect(names(pull("bob", seen)).sort()).toEqual(["client:Gamma", `entry:${c1.id}`, "project:G one"].sort());
  // a client with no projects yet is sent too
  const empty = createClient({ name: "Empty", code: "EM" }, owner);
  const seen2 = pull("owner").nextSince;
  assignClient(empty.id, "bob", "member", owner);
  expect(names(pull("bob", seen2))).toEqual(["client:Empty"]);
});

test("unassigning stops access to the client's projects but keeps what was tracked", () => {
  const before = db.select().from(entries).all().length;
  unassignClient(A.id, "ann", owner);
  expect(clientTeam(A.id).map((t) => t.userId)).not.toContain("ann");
  expect(pull("ann").changes).toEqual([]);
  expect(db.select().from(entries).all().length).toBe(before);
});

test("the catalog: creating under a client you don't lead is refused, under one you lead is accepted", () => {
  const row = (name: string, clientId: string | null): ProjectRow => ({
    id: `w-${name}`,
    clientId,
    name,
    number: 0,
    slug: null,
    color: null,
    archived: null,
    plannedMinutes: null,
    rateCents: null,
    properties: [],
    notes: null,
    billable: true,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    deletedAt: null,
    orgId: null,
    serverSeq: null,
  });
  const refused = pushCatalog(sync("pat"), { clients: [], projects: [row("Cat B", B.id), row("Cat none", null)] });
  expect(refused.projects).toEqual([]);
  expect(refused.rejected?.map((r) => r.reason)).toEqual(["forbidden", "forbidden"]);
  const ok = pushCatalog(sync("pat"), { clients: [], projects: [row("Cat A", A.id)] });
  expect(ok.rejected).toEqual([]);
  expect(ok.projects.map((p) => p.row.name)).toEqual(["Cat A"]);
});

test("leading a client only is enough to add members, not leads; the lead of a client stays an admin's decision", () => {
  const pat = act("pat");
  assignClient(A.id, "ann", "member", pat);
  expect(() => assignClient(A.id, "bob", "lead", pat)).toThrow(/owner or admin/);
  expect(() => assignClient(B.id, "bob", "member", pat)).toThrow(/permission/);
  expect(() => assignClient(A.id, "ghost", "member", pat)).toThrow(/isn't a member/);
  assignClient(A.id, "lea", "lead", owner);
  expect(() => unassignClient(A.id, "lea", pat)).toThrow(/owner or admin/);
  expect(() => assignClient(A.id, "lea", "member", pat)).toThrow(/owner or admin/);
  unassignClient(A.id, "lea", owner);
  unassignClient(A.id, "ann", pat);
});

// ---- fixes from the code review ----

test("a lead (of the client or the project) adds members to a project, but never makes or removes a lead", () => {
  const D = createClient({ name: "Delta", code: "DE" }, owner);
  const d1 = createProject({ name: "D one", clientId: D.id }, owner);
  assignClient(D.id, "pat", "lead", owner); // pat leads every project of Delta through the client
  const pat = act("pat");
  assignProject(d1.id, "ann", "member", pat);
  expect(() => assignProject(d1.id, "ann", "lead", pat)).toThrow(/owner or admin/);
  assignProject(d1.id, "bob", "lead", owner);
  expect(() => unassignProject(d1.id, "bob", pat)).toThrow(/owner or admin/);
  expect(() => assignProject(d1.id, "bob", "member", pat)).toThrow(/owner or admin/); // demoting a lead
  unassignProject(d1.id, "ann", pat); // members come and go
  unassignProject(d1.id, "bob", owner);
  expect(projectTeam(d1.id)).toEqual([]);
});

test("deleting a client keeps its people on its projects: their own rows, a client lead leads", () => {
  const E = createClient({ name: "Epsilon", code: "EP" }, owner);
  const e1 = createProject({ name: "E one", clientId: E.id }, owner);
  const e2 = createProject({ name: "E two", clientId: E.id }, owner);
  assignProject(e2.id, "ann", "member", owner); // a direct row from before the client role stays as it is
  assignClient(E.id, "ann", "member", owner);
  assignClient(E.id, "pat", "lead", owner);
  expect(act("ann").assigned).not.toBe("all");
  removeClient(E.id, owner);

  expect(clientTeam(E.id)).toEqual([]);
  const rolesOn = (projectId: string) => Object.fromEntries(projectTeam(projectId).map((t) => [t.userId, t.role]));
  expect(rolesOn(e1.id)).toEqual({ ann: "member", pat: "lead" });
  expect(rolesOn(e2.id)).toEqual({ ann: "member", pat: "lead" });
  // they still see the projects, now without a client
  const seen = names(pull("ann")).filter((n) => n.startsWith("project:E "));
  expect(seen.sort()).toEqual(["project:E one", "project:E two"]);
});

test("merging projects across clients keeps the time of people who reached the source through its client", () => {
  const F = createClient({ name: "Zeta", code: "ZE" }, owner);
  const G = createClient({ name: "Eta", code: "ET" }, owner);
  const from = createProject({ name: "Zeta one", clientId: F.id }, owner);
  const into = createProject({ name: "Eta one", clientId: G.id }, owner);
  const same = createProject({ name: "Zeta two", clientId: F.id }, owner);
  assignClient(F.id, "ann", "member", owner);
  assignClient(F.id, "bob", "member", owner); // bob tracked nothing on `from`
  insertRow(
    entries,
    { projectId: from.id, startedAt: "2026-01-02T09:00:00Z", endedAt: "2026-01-02T10:00:00Z", userId: "ann" },
    undefined,
    owner,
  );
  const seen = pull("owner").nextSince;
  mergeProjects(from.id, into.id, owner);
  expect(projectTeam(into.id)).toEqual([{ userId: "ann", role: "member" }]);
  // ann's device is sent the project and her entry again, though the cursor is past them
  expect(names(pull("ann", seen))).toContain(`entry:${into.id}`);
  expect(act("ann").assigned).toContain(into.id);
  // within one client nobody needs a row
  const other = createProject({ name: "Zeta three", clientId: F.id }, owner);
  mergeProjects(other.id, same.id, owner);
  expect(projectTeam(same.id)).toEqual([]);
});

test("moving a project to another client keeps the time of people who reached it only through the old client", () => {
  const H = createClient({ name: "Theta", code: "TH" }, owner);
  const I = createClient({ name: "Iota", code: "IO" }, owner);
  const p = createProject({ name: "Theta one", clientId: H.id }, owner);
  assignClient(H.id, "ann", "member", owner); // tracked on it
  assignClient(H.id, "bob", "member", owner); // tracked nothing
  assignClient(H.id, "pat", "lead", owner); // leads the old client, tracked nothing
  insertRow(
    entries,
    { projectId: p.id, startedAt: "2026-01-03T09:00:00Z", endedAt: "2026-01-03T10:00:00Z", userId: "ann" },
    undefined,
    owner,
  );
  const seen = pull("owner").nextSince;
  updateProject(p.id, { clientId: I.id }, owner);
  expect(projectTeam(p.id)).toEqual([{ userId: "ann", role: "member" }]);
  expect(names(pull("ann", seen))).toContain(`entry:${p.id}`);
  expect(act("ann").assigned).toContain(p.id);
  expect(act("bob").assigned).not.toContain(p.id);
  expect(act("pat").led).not.toContain(p.id);
  // someone the new client covers needs no row of their own
  const q = createProject({ name: "Theta two", clientId: H.id }, owner);
  assignClient(I.id, "ann", "member", owner);
  insertRow(
    entries,
    { projectId: q.id, startedAt: "2026-01-04T09:00:00Z", endedAt: "2026-01-04T10:00:00Z", userId: "ann" },
    undefined,
    owner,
  );
  updateProject(q.id, { clientId: I.id }, owner);
  expect(projectTeam(q.id)).toEqual([]);
});
