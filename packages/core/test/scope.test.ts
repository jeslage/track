import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { LOCAL_ACTOR, PERMISSIONS, assertCan, can } = await import("../src/actor");
const { createClient, findClient, listClients, validateClientCode } = await import("../src/clients");
const {
  addEntry,
  deleteEntry,
  entriesBetween,
  getEntry,
  projectTotalMs,
  restoreEntry,
  runningEntry,
  startEntry,
  stopEntry,
  switchEntry,
  updateEntry,
} = await import("../src/entries");
const { createProject, findProjectByName, getProject, listProjects, removeProject, updateProject } = await import(
  "../src/projects"
);
const { projectsByRecency, statusSnapshot } = await import("../src/status");

type Actor = import("../src/actor").Actor;
type Permission = import("../src/actor").Permission;

const all = Object.keys(PERMISSIONS) as Permission[];
const person = (
  userId: string,
  orgId: string,
  permissions: Permission[],
  assigned: Actor["assigned"] = "all",
  led: string[] = [],
): Actor => ({
  userId,
  orgId,
  permissions: new Set(permissions),
  assigned,
  led: new Set(led),
  assignedClients: new Set(),
  ledClients: new Set(),
});

const admin = person("admin", "o1", all);
const hourAgo = () => new Date(Date.now() - 3_600_000);

// One organization with a shared client, two projects, and two members who are each assigned to one of them.
const acme = createClient({ name: "Acme", code: "AC" }, admin);
const site = createProject({ name: "Site", clientId: acme.id }, admin);
const app = createProject({ name: "App", clientId: acme.id }, admin);
const secret = createProject({ name: "Secret" }, admin);
const ann = person("ann", "o1", ["entry:track"], new Set([site.id]));
const bob = person("bob", "o1", ["entry:track"], new Set([site.id, app.id]));
const lead = person("lea", "o1", ["entry:track", "project:create"], new Set([site.id]), [site.id]);

const stopped = (actor: Actor, projectId: string) => {
  const e = startEntry({ projectId, startedAt: hourAgo() }, actor);
  return stopEntry(e.id, new Date(Date.now() - 1_800_000), actor);
};
const annsEntry = stopped(ann, site.id);
const bobsEntry = stopped(bob, app.id);

test("a member sees only their own entries, and nobody else's by id", () => {
  const from = new Date(Date.now() - 86_400_000);
  const to = new Date(Date.now() + 86_400_000);
  expect(entriesBetween(from, to, ann).map((e) => e.id)).toEqual([annsEntry.id]);
  expect(entriesBetween(from, to, bob).map((e) => e.id)).toEqual([bobsEntry.id]);
  expect(getEntry(bobsEntry.id, ann)).toBeUndefined();
  expect(getEntry(annsEntry.id, ann)?.id).toBe(annsEntry.id);
});

test("a person can't edit, stop, delete or restore somebody else's entry, and learns nothing about it", () => {
  const sneaky = (run: () => unknown) => expect(run).toThrow(/doesn't exist/);
  sneaky(() => updateEntry(annsEntry.id, { description: "mine now" }, bob));
  sneaky(() => deleteEntry(annsEntry.id, bob));
  sneaky(() => restoreEntry(annsEntry.id, bob));
  const running = startEntry({ projectId: site.id, startedAt: new Date() }, ann);
  sneaky(() => stopEntry(running.id, new Date(), bob));
  stopEntry(running.id, new Date(Date.now() + 100), ann);
  expect(getEntry(annsEntry.id, ann)?.description).toBeNull();
  // The owner of the entry still can, and an admin can't edit it either (read, not write).
  expect(updateEntry(annsEntry.id, { description: "mine" }, ann).description).toBe("mine");
  sneaky(() => updateEntry(annsEntry.id, { description: "admin" }, admin));
});

test("timers are personal: two people track at once, and each sees only their own", () => {
  const a = startEntry({ projectId: site.id, startedAt: new Date() }, ann);
  const b = startEntry({ projectId: site.id, startedAt: new Date() }, bob);
  expect(runningEntry(ann)?.id).toBe(a.id);
  expect(runningEntry(bob)?.id).toBe(b.id);
  expect(statusSnapshot(new Date(), ann).running?.project).toBe("Site");
  expect(() => startEntry({ projectId: site.id, startedAt: new Date() }, ann)).toThrow(/Already tracking/);
  // switching stops only the actor's own timer
  switchEntry({ projectId: app.id, startedAt: new Date(Date.now() + 10) }, bob);
  expect(getEntry(a.id, ann)?.endedAt).toBeNull();
  stopEntry(a.id, new Date(Date.now() + 100), ann);
  stopEntry(runningEntry(bob)?.id as string, new Date(Date.now() + 200), bob);
});

test("today's total in the status is the person's own", () => {
  const solo = statusSnapshot(new Date(), person("zed", "o1", ["entry:track"], new Set([site.id])));
  expect(solo.todayMs).toBe(0);
  expect(statusSnapshot(new Date(), ann).todayMs).toBeGreaterThan(0);
});

test("a member can only track on, see and pick the projects they are assigned to", () => {
  expect(listProjects(false, ann).map((p) => p.name)).toEqual(["Site"]);
  expect(listProjects(false, bob).map((p) => p.name)).toEqual(["App", "Site"]);
  expect(listProjects(false, admin).map((p) => p.name)).toEqual(["App", "Secret", "Site"]);
  expect(projectsByRecency(false, ann).map((p) => p.name)).toEqual(["Site"]);
  expect(getProject(secret.id, ann)).toBeUndefined();
  expect(findProjectByName("Secret", ann)).toBeUndefined();
  expect(() => startEntry({ projectId: secret.id, startedAt: new Date() }, ann)).toThrow(/doesn't exist/);
  expect(() =>
    addEntry({ projectId: app.id, startedAt: hourAgo(), endedAt: new Date(Date.now() - 1000) }, ann),
  ).toThrow(/doesn't exist/);
  expect(() => updateEntry(annsEntry.id, { projectId: app.id }, ann)).toThrow(/doesn't exist/);
  expect(listClients(ann).map((c) => c.name)).toEqual(["Acme"]);
  expect(listClients(person("cat", "o1", ["entry:track"], new Set([secret.id])))).toEqual([]);
});

test("a project lead sees everyone's entries on their project, and may edit it", () => {
  const from = new Date(Date.now() - 86_400_000);
  const to = new Date(Date.now() + 86_400_000);
  const bobOnSite = addEntry(
    { projectId: site.id, startedAt: new Date(Date.now() - 7_200_000), endedAt: new Date(Date.now() - 5_400_000) },
    bob,
  );
  const seen = entriesBetween(from, to, lead).map((e) => e.id);
  expect(seen).toContain(bobOnSite.id);
  expect(seen).toContain(annsEntry.id);
  expect(seen).not.toContain(bobsEntry.id); // on a project the lead doesn't lead
  expect(projectTotalMs(site.id, new Date(), lead)).toBeGreaterThan(projectTotalMs(site.id, new Date(), ann));
  expect(updateProject(site.id, { tags: ["x"] }, lead).tags).toEqual(["x"]);
  expect(() => updateProject(app.id, { tags: ["x"] }, lead)).toThrow(/permission|doesn't exist/);
  expect(() => removeProject(site.id, { withEntries: true }, lead)).toThrow(/permission/);
});

test("read-all sees every entry in the organization, but nothing of another organization", () => {
  const boss = person("boss", "o1", all);
  const from = new Date(Date.now() - 86_400_000);
  const to = new Date(Date.now() + 86_400_000);
  const ids = entriesBetween(from, to, boss).map((e) => e.id);
  expect(ids).toEqual(expect.arrayContaining([annsEntry.id, bobsEntry.id]));
  const stranger = person("eve", "o2", all);
  expect(entriesBetween(from, to, stranger)).toEqual([]);
  expect(listProjects(true, stranger)).toEqual([]);
  expect(listClients(stranger)).toEqual([]);
  expect(getProject(site.id, stranger)).toBeUndefined();
  expect(() => updateProject(site.id, { name: "Hacked" }, stranger)).toThrow(/doesn't exist/);
  expect(() => updateEntry(annsEntry.id, { description: "x" }, stranger)).toThrow(/doesn't exist/);
});

test("names, codes and numbers are per organization", () => {
  const other = person("eve", "o2", all);
  const theirs = createClient({ name: "Acme", code: "AC" }, other); // same name and code, other organization
  const theirProject = createProject({ name: "Site", clientId: theirs.id }, other);
  expect(theirProject.number).toBe(1);
  expect(theirProject.orgId).toBe("o2");
  expect(site.orgId).toBe("o1");
  expect(() => createProject({ name: "Site", clientId: acme.id }, admin)).toThrow(/already exists/);
  expect(validateClientCode("AC", undefined, admin)).toMatch(/already used/);
  expect(findClient("Acme", admin)?.id).toBe(acme.id);
  expect(findClient("Acme", other)?.id).toBe(theirs.id);
  // a client of another organization can't be used for a project
  expect(() => createProject({ name: "Sneaky", clientId: acme.id }, other)).toThrow(/doesn't exist/);
  // INT numbers count per organization too
  expect(createProject({ name: "Internal two" }, other).number).toBe(1);
});

test("names stay unique across the organization even for projects a person can't see", () => {
  expect(() => createProject({ name: "Secret" }, lead)).toThrow(/already exists/);
});

test("rows are stamped with the acting account", () => {
  expect(annsEntry.userId).toBe("ann");
  expect(annsEntry.orgId).toBe("o1");
  expect(bobsEntry.userId).toBe("bob");
});

test("leading a project grants its permissions for that project only", () => {
  expect(can(lead, "project:update", { projectId: site.id })).toBe(true);
  expect(can(lead, "project:assign", { projectId: site.id })).toBe(true);
  expect(can(lead, "project:update", { projectId: app.id })).toBe(false);
  expect(can(lead, "project:update")).toBe(false);
  expect(can(lead, "project:delete", { projectId: site.id })).toBe(false); // deleting stays with admins
  expect(() => assertCan(ann, "project:update", { projectId: site.id })).toThrow(/permission/);
});

test("the local actor is not scoped at all", () => {
  expect(listProjects(false, LOCAL_ACTOR).length).toBe(listProjects().length);
  expect(getEntry(annsEntry.id, LOCAL_ACTOR)?.id).toBe(annsEntry.id);
  expect(entriesBetween(new Date(0), new Date(Date.now() + 1e9), LOCAL_ACTOR).length).toBe(
    entriesBetween(new Date(0), new Date(Date.now() + 1e9)).length,
  );
});
