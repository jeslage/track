import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { clients, entries, getDb, projects } = await import("@track/db");
const { LOCAL_ACTOR, ownerActor, PERMISSIONS, can, requireExplicitActors } = await import("../src/actor");
const { assignClient, assignProject, setAssignments, unassignClient, unassignProject } = await import(
  "../src/assignments"
);
const { addClient, createClient, removeClient, updateClient } = await import("../src/clients");
const { addEntry, deleteEntry, finishEntry, restoreEntry, startEntry, stopEntry, switchEntry, updateEntry } =
  await import("../src/entries");
const { createProject, mergeProjects, removeProject, updateProject } = await import("../src/projects");
const { TrackError } = await import("../src/errors");

type Actor = import("../src/actor").Actor;
type Permission = import("../src/actor").Permission;

const actorWith = (...permissions: Permission[]): Actor => ({
  userId: "u1",
  orgId: "o1",
  permissions: new Set(permissions),
  assigned: "all",
  led: new Set(),
  assignedClients: new Set(),
  ledClients: new Set(),
});
const nobody = actorWith();

// The fixtures belong to the account the matrix acts as (a scoped actor only reaches its own organization's rows).
const setup = actorWith(...(Object.keys(PERMISSIONS) as Permission[]));
const client = createClient({ name: "Actor client" }, setup);
const project = createProject({ name: "Actor project" }, setup);
const other = createProject({ name: "Actor other" }, setup);
const entry = startEntry({ projectId: project.id, startedAt: new Date(Date.now() - 3_600_000) }, setup);
stopEntry(entry.id, new Date(Date.now() - 1_800_000), setup);

const hourAgo = () => new Date(Date.now() - 3_600_000);
const counts = () => [clients, projects, entries].map((t) => getDb().select().from(t).all().length);

// Every mutation in core with the permissions it needs. Add new mutations here: the permission matrix is the contract.
const mutations: [name: string, needs: Permission[], run: (actor: Actor) => unknown][] = [
  ["startEntry", ["entry:track"], (a) => startEntry({ projectId: project.id, startedAt: new Date() }, a)],
  [
    "addEntry",
    ["entry:track"],
    (a) => addEntry({ projectId: project.id, startedAt: hourAgo(), endedAt: new Date(Date.now() - 1_000) }, a),
  ],
  ["updateEntry", ["entry:track"], (a) => updateEntry(entry.id, { description: "x" }, a)],
  ["deleteEntry", ["entry:track"], (a) => deleteEntry(entry.id, a)],
  ["restoreEntry", ["entry:track"], (a) => restoreEntry(entry.id, a)],
  ["stopEntry", ["entry:track"], (a) => stopEntry(entry.id, new Date(), a)],
  ["finishEntry", ["entry:track"], (a) => finishEntry(entry.id, new Date(), a)],
  ["switchEntry", ["entry:track"], (a) => switchEntry({ projectId: project.id, startedAt: new Date() }, a)],
  ["createClient", ["client:manage"], (a) => createClient({ name: "Nope" }, a)],
  ["addClient", ["client:manage"], (a) => addClient("Nope", undefined, undefined, a)],
  ["updateClient", ["client:manage"], (a) => updateClient(client.id, { notes: "x" }, a)],
  ["removeClient", ["client:manage"], (a) => removeClient(client.id, a)],
  ["createProject", ["project:create"], (a) => createProject({ name: "Nope" }, a)],
  ["updateProject", ["project:update"], (a) => updateProject(project.id, { tags: ["x"] }, a)],
  ["removeProject", ["project:delete"], (a) => removeProject(project.id, {}, a)],
  ["mergeProjects", ["project:update", "project:delete"], (a) => mergeProjects(project.id, other.id, a)],
  ["assignProject", ["project:assign"], (a) => assignProject(project.id, "u1", "member", a)],
  ["unassignProject", ["project:assign"], (a) => unassignProject(project.id, "u1", a)],
  ["assignClient", ["project:assign"], (a) => assignClient(client.id, "u1", "member", a)],
  ["unassignClient", ["project:assign"], (a) => unassignClient(client.id, "u1", a)],
  ["setAssignments", ["project:assign"], (a) => setAssignments("u1", { clients: { [client.id]: "member" } }, a)],
];

test("without the permission every mutation is refused with a TrackError and writes nothing", () => {
  const before = counts();
  for (const [name, , run] of mutations) {
    expect(() => run(nobody), name).toThrow(TrackError);
    expect(() => run(nobody), name).toThrow(/permission/);
  }
  expect(counts()).toEqual(before);
});

test("having only some of the needed permissions is not enough", () => {
  for (const [name, needs, run] of mutations) {
    for (const missing of needs) {
      const partial = actorWith(...needs.filter((p) => p !== missing));
      expect(() => run(partial), `${name} without ${missing}`).toThrow(/permission/);
    }
  }
});

test("the matrix covers every permission", () => {
  // Read permissions, and ones whose mutation is not built yet, have no row (the scope tests cover them).
  const unbuilt: Permission[] = [
    "entry:read-all",
    "member:invite", // the member functions live in @track/auth, and are tested there
    "member:manage",
    "org:manage",
    "org:update", // the organization's time zone lives in @track/auth, tested there
    "project:create-in-client", // scoped to a client: the permission by client matrix in client-members.test.ts
  ];
  const used = new Set([...mutations.flatMap(([, needs]) => needs), ...unbuilt]);
  expect([...used].sort()).toEqual((Object.keys(PERMISSIONS) as Permission[]).sort());
});

test("permissions are independent: a tracker can track but not create projects", () => {
  const tracker = actorWith("entry:track");
  const e = startEntry({ projectId: project.id, startedAt: new Date() }, tracker);
  stopEntry(e.id, new Date(Date.now() + 500), tracker);
  expect(() => createProject({ name: "Tracker project" }, tracker)).toThrow(/create projects/);

  const owner = actorWith("project:create");
  expect(createProject({ name: "Owner project" }, owner).name).toBe("Owner project");
  expect(() => startEntry({ projectId: project.id, startedAt: new Date() }, owner)).toThrow(/track time/);
});

test("the local actor may do everything, and is the default", () => {
  for (const permission of Object.keys(PERMISSIONS) as Permission[]) expect(can(LOCAL_ACTOR, permission)).toBe(true);
  expect(createProject({ name: "Default actor project" }).name).toBe("Default actor project");
});

test("in server mode a missing actor is a bug, and an explicit one is threaded through nested calls", () => {
  requireExplicitActors();
  try {
    expect(() => createProject({ name: "No actor" })).toThrow(/No actor/);
    expect(() => startEntry({ projectId: project.id, startedAt: new Date() })).toThrow(/No actor/);

    // switchEntry -> finishEntry -> stopEntry/deleteEntry and startEntry all get the actor, none falls back to the default.
    const admin = actorWith(...(Object.keys(PERMISSIONS) as Permission[]));
    startEntry({ projectId: project.id, startedAt: new Date() }, admin);
    const { started, stopped } = switchEntry({ projectId: other.id, startedAt: new Date() }, admin);
    expect(stopped?.discarded).toBe(true); // shorter than the minimum, so deleted
    expect(started.projectId).toBe(other.id);
    expect(addClient("Actor client", undefined, undefined, admin).id).toBe(client.id);
  } finally {
    requireExplicitActors(false);
  }
});

test("an owner actor has every right, and an account of its own", () => {
  const owner = ownerActor("user-1");
  expect([owner.userId, owner.orgId]).toEqual(["user-1", null]);
  for (const permission of Object.keys(PERMISSIONS) as Permission[]) expect(can(owner, permission)).toBe(true);
});
