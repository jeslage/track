import { afterAll, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { clientMembers, clients, entries, getDb, member, organization, projectMembers, projects, user } = await import(
  "@track/db"
);
const { and, eq } = await import("drizzle-orm");
const { assignClient, assignProject, projectTeam, unassignProject } = await import("../src/assignments");
const { permissionsForRole } = await import("../src/roles");
const { pullChanges, pushCatalog, pushEntries } = await import("../src/sync-server");
const { createClient, updateClient } = await import("../src/clients");
const { createProject, updateProject } = await import("../src/projects");
const { insertRow, updateRow, useSyncRole } = await import("../src/store");
type SyncActor = import("@track/sync").SyncActor;
type EntryRow = import("@track/sync").EntryRow;
type ClientRow = import("@track/sync").ClientRow;
type ProjectRow = import("@track/sync").ProjectRow;
type Actor = import("../src/actor").Actor;
type Role = import("../src/pure").Role;

const ORG = "org-1";
useSyncRole({ kind: "server", userId: "owner", orgId: ORG });
afterAll(() => useSyncRole({ kind: "client" }));

// One organization with an owner, a project owner and two members, as the auth package would have made them.
const db = getDb();
db.insert(organization).values({ id: ORG, name: "track", slug: "track", createdAt: new Date() }).run();
const people: Record<string, Role> = { owner: "owner", pat: "member", ann: "member", bob: "member" };
for (const [id, role] of Object.entries(people)) {
  db.insert(user)
    .values({ id, name: id, email: `${id}@x.io`, createdAt: new Date(), updatedAt: new Date() })
    .run();
  db.insert(member)
    .values({ id: `m-${id}`, organizationId: ORG, userId: id, role, createdAt: new Date() })
    .run();
}
/** What the server resolves for a request: role permissions, and the projects from `project_members`. */
function sync(id: string): SyncActor {
  const role = people[id] as Role;
  const rows = db.select().from(projectMembers).where(eq(projectMembers.userId, id)).all();
  const crows = db.select().from(clientMembers).where(eq(clientMembers.userId, id)).all();
  const ledClients = crows.filter((r) => r.role === "lead").map((r) => r.clientId);
  // working for a client reaches all its projects (the auth package does the same on every request)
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
const core = (id: string): Actor => {
  const s = sync(id);
  return {
    userId: id,
    orgId: ORG,
    permissions: new Set(s.scope?.permissions as never),
    assigned: s.scope?.projects === "all" ? "all" : new Set(s.scope?.projects),
    led: new Set(s.scope?.led),
    assignedClients: new Set(s.scope?.clients),
    ledClients: new Set(s.scope?.ledClients),
  };
};

const owner = core("owner");
const acme = createClient({ name: "Acme", code: "AC" }, owner);
const site = createProject({ name: "Site", clientId: acme.id }, owner);
const app = createProject({ name: "App" }, owner);
// the client a project owner leads: the only one they may create projects under
const pats = createClient({ name: "Pats", code: "PT" }, owner);
assignClient(pats.id, "pat", "lead", owner);
const at = (m: number) => new Date(Date.UTC(2026, 0, 1, 9, m)).toISOString();
let n = 0;
const wire = (projectId: string, over: Partial<EntryRow> = {}): EntryRow => ({
  id: `e${++n}`,
  projectId,
  description: null,
  startedAt: at(0),
  endedAt: at(30),
  branch: null,
  source: "cli",
  userId: null,
  orgId: null,
  createdAt: at(0),
  updatedAt: at(30),
  deletedAt: null,
  serverSeq: null,
  ...over,
});
const pull = (id: string, since = 0) => pullChanges(sync(id), since, 500);
const names = (r: ReturnType<typeof pull>) =>
  r.changes.map((c) =>
    c.table === "entry" ? `entry:${c.row.projectId}` : `${c.table}:${(c.row as { name: string }).name}`,
  );

test("the owner is given everything; a member nothing until they are assigned", () => {
  insertRow(entries, { projectId: site.id, startedAt: at(0), endedAt: at(20), userId: "ann" }, undefined, owner);
  // a device holds its own person's time: the owner gets the catalog, not ann's entry
  expect(names(pull("owner")).sort()).toEqual(["client:Acme", "client:Pats", "project:App", "project:Site"].sort());
  expect(pull("ann").changes).toEqual([]);
});

test("assigning a member delivers the project, its client and their own entries, though their cursor is past them", () => {
  const cursor = pull("ann").nextSince; // 0: nothing was visible
  const seen = pullChanges(sync("owner"), 0, 500).nextSince;
  assignProject(site.id, "ann", "member", owner);
  const after = pull("ann", Math.max(cursor, seen));
  expect(names(after).sort()).toEqual(["client:Acme", `entry:${site.id}`, "project:Site"].sort());
  // and nothing of the project they aren't on
  expect(names(pull("ann"))).not.toContain("project:App");
});

test("a member's pull has others' entries on a shared project left out", () => {
  insertRow(entries, { projectId: site.id, startedAt: at(40), endedAt: at(50), userId: "bob" }, undefined, owner);
  assignProject(site.id, "bob", "member", owner);
  expect(pull("ann").changes.filter((c) => c.table === "entry" && c.row.userId !== "ann")).toEqual([]);
  expect(
    pull("bob")
      .changes.filter((c) => c.table === "entry")
      .every((c) => c.row.userId === "bob"),
  ).toBe(true);
});

test("after an unassignment the server stops sending that project", () => {
  const upTo = pull("bob").nextSince;
  unassignProject(site.id, "bob", owner);
  updateProject(site.id, { color: "edited" }, owner);
  // nor their own entries on it: a device can't hold an entry whose project it was never given
  const bobs = db
    .select()
    .from(entries)
    .where(and(eq(entries.projectId, site.id), eq(entries.userId, "bob")))
    .get();
  updateRow(entries, bobs?.id as string, { description: "edited later" });
  expect(names(pull("bob", upTo))).toEqual([]);
  expect(names(pull("ann", upTo))).toContain("project:Site"); // ann still gets it
});

test("pull pages stay full for a member: the page is made of rows they get", () => {
  for (let i = 0; i < 6; i++) project_(`Filler ${i}`);
  const page = pullChanges(sync("ann"), 0, 2);
  expect(page.changes.length).toBe(2);
  expect(page.hasMore).toBe(true);
  const next = pullChanges(sync("ann"), page.nextSince, 500);
  expect(next.changes.every((c) => c.table !== "project" || (c.row as { name: string }).name === "Site")).toBe(true);
});
function project_(name: string) {
  return createProject({ name }, owner);
}

test("an entry can only be pushed to a project the member is assigned to, and to track at all", () => {
  const [ok, wrong] = pushEntries(sync("ann"), [wire(site.id), wire(app.id)]);
  expect(ok?.status).toBe("accepted");
  expect(wrong).toMatchObject({ status: "rejected", reason: "forbidden" });
  expect(db.select().from(entries).where(eq(entries.projectId, app.id)).all()).toEqual([]);
  // a role without the right to track is refused everywhere
  const mute: SyncActor = { ...sync("ann"), scope: { permissions: [], projects: "all", led: [] } };
  expect(pushEntries(mute, [wire(site.id)])[0]).toMatchObject({ status: "rejected", reason: "forbidden" });
  // a project that doesn't exist is still "missing parent"
  expect(pushEntries(sync("ann"), [wire("nope")])[0]).toMatchObject({ reason: "missing_parent" });
});

const wireClient = (name: string, over: Partial<ClientRow> = {}): ClientRow => ({
  id: `wc${++n}`,
  name,
  code: null,
  color: null,
  notes: null,
  currency: null,
  rateCents: null,
  properties: [],
  createdAt: at(0),
  updatedAt: at(10),
  deletedAt: null,
  orgId: null,
  serverSeq: null,
  ...over,
});
const wireProject = (name: string, over: Partial<ProjectRow> = {}): ProjectRow => ({
  id: `wp${++n}`,
  clientId: null,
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
  createdAt: at(0),
  updatedAt: at(10),
  deletedAt: null,
  orgId: null,
  serverSeq: null,
  ...over,
});

test("a member can't create clients or projects: the rows are refused and nothing is written", () => {
  const before = [db.select().from(clients).all().length, db.select().from(projects).all().length];
  const c = wireClient("Sneaky client");
  const p = wireProject("Sneaky project");
  const answer = pushCatalog(sync("ann"), { clients: [c], projects: [p] });
  expect(answer.clients).toEqual([]);
  expect(answer.projects).toEqual([]);
  expect(answer.rejected).toEqual([
    { table: "client", localId: c.id, reason: "forbidden" },
    { table: "project", localId: p.id, reason: "forbidden" },
  ]);
  expect([db.select().from(clients).all().length, db.select().from(projects).all().length]).toEqual(before);
});

test("a project owner creates projects, becomes their lead, and can't create clients", () => {
  const pat = sync("pat");
  const refused = pushCatalog(pat, { clients: [wireClient("Pat client")], projects: [] });
  expect(refused.rejected?.length).toBe(1);

  const p = wireProject("Pat project", { clientId: pats.id });
  const answer = pushCatalog(pat, { clients: [], projects: [p] });
  expect(answer.projects.map((x) => x.row.name)).toEqual(["Pat project"]);
  expect(answer.rejected).toEqual([]);
  expect(answer.projects[0]?.row.number).toBeGreaterThan(0);
  expect(projectTeam(p.id)).toEqual([{ userId: "pat", role: "lead" }]);
  expect(sync("pat").scope?.led).toContain(p.id);
  // a project under a client that was refused (the server doesn't have it) is refused too
  const orphan = wireProject("Orphan", { clientId: "no-such-client" });
  expect(pushCatalog(sync("pat"), { clients: [], projects: [orphan] }).rejected?.length).toBe(1);
});

test("editing needs the right on that project: a lead may, another project owner may not, deleting is an admin's", () => {
  const mine = db.select().from(projects).where(eq(projects.name, "Pat project")).get() as ProjectRow & { id: string };
  const edit = (over: Partial<ProjectRow>): ProjectRow => ({
    ...(mine as unknown as ProjectRow),
    updatedAt: at(100),
    ...over,
  });

  const lead = pushCatalog(sync("pat"), { clients: [], projects: [edit({ color: "x" })] });
  expect(lead.projects.map((x) => x.row.color)).toEqual(["x"]);
  // a project they don't lead
  const site_ = db.select().from(projects).where(eq(projects.id, site.id)).get() as unknown as ProjectRow;
  assignProject(site.id, "pat", "member", owner);
  const notLead = pushCatalog(sync("pat"), {
    clients: [],
    projects: [{ ...site_, updatedAt: new Date(Date.now() + 60_000).toISOString(), color: "y" }],
  });
  expect(notLead.rejected?.map((r) => r.table)).toEqual(["project"]);
  // leading doesn't allow deleting
  const del = pushCatalog(sync("pat"), { clients: [], projects: [edit({ deletedAt: at(100) })] });
  expect(del.rejected?.length).toBe(1);
  expect(pushCatalog(sync("owner"), { clients: [], projects: [edit({ deletedAt: at(100) })] }).rejected).toEqual([]);
});

test("a project the member doesn't see can't be matched by name or id either", () => {
  const twin = wireProject("App"); // the same name as a project ann isn't on
  expect(pushCatalog(sync("ann"), { clients: [], projects: [twin] }).rejected?.length).toBe(1);
});

test("assigning needs the right on that project, and a real member of the organization", () => {
  expect(() => assignProject(site.id, "bob", "member", core("ann"))).toThrow(/permission/);
  expect(() => assignProject(app.id, "bob", "member", core("pat"))).toThrow(/permission|doesn't exist/);
  expect(() => assignProject(site.id, "ghost", "member", owner)).toThrow(/isn't a member/);
  // "Pat project" was deleted above, and nobody can be put on a deleted project
  const gone = db.select().from(projects).where(eq(projects.name, "Pat project")).get() as { id: string };
  expect(() => assignProject(gone.id, "bob", "member", owner)).toThrow(/doesn't exist/);
  pushCatalog(sync("pat"), { clients: [], projects: [wireProject("Pat second", { clientId: pats.id })] });
  const mine = db.select().from(projects).where(eq(projects.name, "Pat second")).get() as { id: string };
  assignProject(mine.id, "bob", "member", core("pat")); // a lead assigns on their own project
  expect(
    projectTeam(mine.id)
      .map((t) => t.userId)
      .sort(),
  ).toEqual(["bob", "pat"]);
  expect(() => assignProject(mine.id, "bob", "lead", core("pat"))).toThrow(/owner or admin/); // not a lead
  assignProject(mine.id, "bob", "lead", owner); // that is for an owner or admin
  expect(
    db
      .select()
      .from(projectMembers)
      .where(and(eq(projectMembers.projectId, mine.id), eq(projectMembers.userId, "bob")))
      .get()?.role,
  ).toBe("lead");
});

test("entries on a project the member lost don't crowd the visible ones out of a page", () => {
  const cat = createProject({ name: "Paging project" }, owner);
  const lost = createProject({ name: "Lost project" }, owner);
  for (let i = 0; i < 3; i++)
    insertRow(
      entries,
      { projectId: lost.id, startedAt: at(60 + i), endedAt: at(61 + i), userId: "cy" },
      undefined,
      owner,
    );
  insertRow(entries, { projectId: cat.id, startedAt: at(90), endedAt: at(95), userId: "cy" }, undefined, owner);
  db.insert(user)
    .values({ id: "cy", name: "cy", email: "cy@x.io", createdAt: new Date(), updatedAt: new Date() })
    .run();
  db.insert(member)
    .values({ id: "m-cy", organizationId: ORG, userId: "cy", role: "member", createdAt: new Date() })
    .run();
  people.cy = "member";
  assignProject(cat.id, "cy", "member", owner);
  const page = pullChanges(sync("cy"), 0, 1);
  expect(page.changes.map((c) => c.table)).toEqual(["project"]); // the project comes first
  const all: string[] = [];
  let since = 0;
  for (let i = 0; i < 10; i++) {
    const p = pullChanges(sync("cy"), since, 1);
    all.push(...p.changes.map((c) => c.table));
    since = p.nextSince;
    if (!p.hasMore) break;
  }
  expect(all).toEqual(["project", "entry"]);
});

// ---- fixes from the independent review ----

test("a lead's catalog edit can't pin a far-future time, bring back a deleted project, or take another's name", () => {
  const mine = pushCatalog(sync("pat"), { clients: [], projects: [wireProject("Led by pat", { clientId: pats.id })] })
    .projects[0]?.row as ProjectRow;
  const pat = sync("pat"); // now it leads the project
  const future = new Date(Date.now() + 365 * 86_400_000).toISOString();
  const stored = pushCatalog(pat, { clients: [], projects: [{ ...mine, color: "x", updatedAt: future }] });
  expect(Date.parse(stored.projects[0]?.row.updatedAt as string)).toBeLessThan(Date.now() + 6 * 60_000);

  const rename = pushCatalog(pat, {
    clients: [],
    projects: [{ ...mine, name: `INT-${app.number}`, updatedAt: new Date(Date.now() + 1000).toISOString() }],
  });
  expect(rename.rejected?.map((r) => r.table)).toEqual(["project"]); // that is another project's key

  removeProject_(mine.id);
  const restore = pushCatalog(pat, {
    clients: [],
    projects: [{ ...mine, deletedAt: null, updatedAt: new Date(Date.now() + 2000).toISOString() }],
  });
  expect(restore.rejected?.length).toBe(1);
  expect(db.select().from(projects).where(eq(projects.id, mine.id)).get()?.deletedAt).not.toBeNull();
});
function removeProject_(id: string) {
  const { removeProject } = require("../src/projects") as typeof import("../src/projects");
  removeProject(id, { withEntries: true }, owner);
}

test("moving a project to another client sends that client to the project's members", () => {
  const beta = createClient({ name: "Beta", code: "BE" }, owner);
  const mover = createProject({ name: "Mover" }, owner);
  assignProject(mover.id, "ann", "member", owner);
  const cursor = pull("ann").nextSince;
  updateProject(mover.id, { clientId: beta.id }, owner);
  const names_ = names(pull("ann", cursor));
  expect(names_).toContain("client:Beta");
  expect(names_).toContain("project:Mover");
});

test("sending rows again is not an edit: an offline edit made before it still wins", () => {
  const p = createProject({ name: "Redeliver" }, owner);
  const e = insertRow(entries, { projectId: p.id, startedAt: at(0), endedAt: at(5), userId: "bob" }, undefined, owner);
  const before = db.select().from(entries).where(eq(entries.id, e.id)).get();
  assignProject(p.id, "bob", "member", owner);
  assignProject(p.id, "bob", "lead", owner); // a role change
  const after = db.select().from(entries).where(eq(entries.id, e.id)).get();
  expect(after?.updatedAt).toBe(before?.updatedAt);
  expect(after?.serverSeq).toBeGreaterThan(before?.serverSeq as number); // but it was sent again
  const projectAfter = db.select().from(projects).where(eq(projects.id, p.id)).get();
  expect(projectAfter?.updatedAt).toBe(p.updatedAt);
});

test("an error about a name that exists never tells a project's real name to somebody who can't see it", () => {
  const hidden = createProject({ name: "Secret Merger" }, owner);
  const key = `${"INT"}-${hidden.number}`;
  const attempt = () => createProject({ name: key, clientId: pats.id }, core("pat"));
  expect(attempt).toThrow(/already exists/);
  expect(attempt).not.toThrow(/Secret Merger/);
});

test("merging projects gives the people on the old one the new one, so they keep their entries", () => {
  const { mergeProjects } = require("../src/projects") as typeof import("../src/projects");
  const from = createProject({ name: "Merge from" }, owner);
  const into = createProject({ name: "Merge into" }, owner);
  assignProject(from.id, "cy", "member", owner);
  insertRow(entries, { projectId: from.id, startedAt: at(10), endedAt: at(20), userId: "cy" }, undefined, owner);
  const cursor = pull("cy").nextSince;
  mergeProjects(from.id, into.id, owner);
  const after = pull("cy", cursor);
  expect(names(after)).toContain("project:Merge into");
  expect(names(after)).toContain(`entry:${into.id}`);
});

test("a lead moving their project to another client through the catalog sends that client to its members", () => {
  const gamma = createClient({ name: "Gamma", code: "GA" }, owner);
  assignClient(gamma.id, "pat", "lead", owner); // moving under a client needs the right to create there
  const made = pushCatalog(sync("pat"), { clients: [], projects: [wireProject("Move me", { clientId: pats.id })] })
    .projects[0]?.row as ProjectRow;
  assignProject(made.id, "cy", "member", owner);
  const cursor = pull("cy").nextSince;
  const moved = pushCatalog(sync("pat"), {
    clients: [],
    projects: [{ ...made, clientId: gamma.id, updatedAt: new Date(Date.now() + 1000).toISOString() }],
  });
  expect(moved.rejected).toEqual([]);
  expect(names(pull("cy", cursor))).toContain("client:Gamma");
});

test("a budget goes only to those who may see everyone's time on the project", () => {
  const budgeted = createProject({ name: "Budgeted", clientId: acme.id, plannedMinutes: 600 }, owner);
  assignProject(budgeted.id, "ann", "member", owner);
  assignProject(budgeted.id, "bob", "lead", owner);
  const budgetOf = (id: string) =>
    pull(id).changes.find((c) => c.table === "project" && c.row.id === budgeted.id)?.row as ProjectRow | undefined;
  expect(budgetOf("owner")?.plannedMinutes).toBe(600);
  expect(budgetOf("bob")?.plannedMinutes).toBe(600); // a lead sees it
  expect(budgetOf("ann")).toBeDefined();
  expect(budgetOf("ann")?.plannedMinutes).toBeNull(); // a member gets the project without it
  // asking about it through the catalog doesn't give it away either
  const twin = wireProject("Budgeted", { id: budgeted.id, clientId: acme.id, updatedAt: at(0) });
  const answer = pushCatalog(sync("ann"), { clients: [], projects: [twin] });
  expect(answer.rejected).toEqual([]);
  expect(answer.projects[0]?.row.plannedMinutes).toBeNull();
});

test("a rate goes only to those who may see everyone's time, like a budget", () => {
  updateClient(acme.id, { currency: "EUR", rateCents: 9000 }, owner);
  const rated = createProject({ name: "Rated", clientId: acme.id, rateCents: 12000 }, owner);
  assignProject(rated.id, "ann", "member", owner);
  assignProject(rated.id, "bob", "lead", owner);
  const rateOf = (id: string) =>
    (pull(id).changes.find((c) => c.table === "project" && c.row.id === rated.id)?.row as ProjectRow | undefined)
      ?.rateCents;
  expect(rateOf("owner")).toBe(12000);
  expect(rateOf("bob")).toBe(12000);
  expect(rateOf("ann")).toBeNull();
  const clientRate = (id: string) =>
    (pull(id).changes.find((c) => c.table === "client" && c.row.id === acme.id)?.row as ClientRow | undefined)
      ?.rateCents;
  expect(clientRate("owner")).toBe(9000);
  expect(clientRate("ann")).toBeNull();
});

test("a project moved to another client through the catalog keeps the time of people who reached it only through the old one", () => {
  const from = createClient({ name: "Move from", code: "MF" }, owner);
  const to = createClient({ name: "Move to", code: "MT" }, owner);
  assignClient(from.id, "pat", "lead", owner);
  assignClient(to.id, "pat", "lead", owner);
  assignClient(from.id, "ann", "member", owner); // reaches the project only through the old client
  const made = pushCatalog(sync("pat"), { clients: [], projects: [wireProject("Moving", { clientId: from.id })] })
    .projects[0]?.row as ProjectRow;
  insertRow(entries, { projectId: made.id, startedAt: at(10), endedAt: at(20), userId: "ann" }, undefined, owner);
  const cursor = pull("ann").nextSince;

  const moved = pushCatalog(sync("pat"), {
    clients: [],
    projects: [{ ...made, clientId: to.id, updatedAt: new Date(Date.now() + 1000).toISOString() }],
  });
  expect(moved.rejected).toEqual([]);
  // ann got a member row, so the project is still hers and her own time on it keeps arriving and can be pushed
  expect(
    db
      .select()
      .from(projectMembers)
      .where(and(eq(projectMembers.projectId, made.id), eq(projectMembers.userId, "ann")))
      .get()?.role,
  ).toBe("member");
  expect(names(pull("ann", cursor))).toContain("project:Moving");
  const push = pushEntries(sync("ann"), [wire(made.id, { userId: "ann", orgId: ORG })]);
  expect(push[0]?.status).not.toBe("rejected");
});
