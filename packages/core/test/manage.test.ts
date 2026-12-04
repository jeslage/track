import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { DELETE_PROJECT_PHRASE, isDeleteProjectPhrase } = await import("../src/pure");
const { addClient, createClient, listClients, removeClient, updateClient } = await import("../src/clients");
const { createProject, findProjectByName, getProject, mergeProjects, projectKey, removeProject, updateProject } =
  await import("../src/projects");
const { addEntry, deleteEntry, getEntry, runningEntry, startEntry, stopEntry } = await import("../src/entries");
const { entryCount, linkPath, projectsForPath } = await import("../src/projects");
const { TrackError } = await import("../src/errors");

test("createClient checks name, code and color; addClient reuses an existing client", () => {
  const acme = createClient({ name: " Acme ", code: "ac", color: "Blue", notes: " hi " });
  expect([acme.name, acme.code, acme.color, acme.notes]).toEqual(["Acme", "AC", "blue", "hi"]);

  expect(() => createClient({ name: "acme" })).toThrow("already exists");
  expect(() => createClient({ name: "  " })).toThrow("Enter a name");
  expect(() => createClient({ name: "Other", code: "AC" })).toThrow("already used");
  expect(() => createClient({ name: "Other", code: "x" })).toThrow(TrackError);
  expect(() => createClient({ name: "Other", color: "plaid" })).toThrow("Unknown color");

  expect(addClient("Acme").id).toBe(acme.id); // existing: returned as is
  expect(addClient("Brand New").code).toBeTruthy();
});

test("updateClient validates and a code change renames project keys", () => {
  const c = createClient({ name: "Mayer", code: "MA" });
  const other = createClient({ name: "Zed", code: "ZE" });
  const p = createProject({ name: "Site", clientId: c.id });
  expect(projectKey(getProject(p.id)!)).toBe("MA-1");

  expect(() => updateClient(c.id, { name: "zed" })).toThrow("already exists");
  expect(() => updateClient(c.id, { code: "ZE" })).toThrow("already used");
  expect(() => updateClient(c.id, { color: "nope" })).toThrow("Unknown color");
  expect(() => updateClient("missing", { name: "X" })).toThrow("doesn't exist");

  const u = updateClient(c.id, { name: "Mayer GmbH", code: "may", color: "ROSE", notes: "" });
  expect([u.name, u.code, u.color, u.notes]).toEqual(["Mayer GmbH", "MAY", "rose", null]);
  expect(updateClient(c.id, { name: "Mayer GmbH" }).code).toBe("MAY"); // unchanged values pass
  expect(projectKey(getProject(p.id)!)).toBe("MAY-1");
  expect(other.code).toBe("ZE");
});

test("projects: names and clients are checked, removing needs no entries", () => {
  const c = createClient({ name: "Proj Co", code: "PC" });
  const a = createProject({ name: "Alpha", clientId: c.id });

  expect(() => createProject({ name: "alpha", clientId: c.id })).toThrow("already exists");
  expect(() => createProject({ name: "PC-1" })).toThrow("already exists"); // another project's key
  expect(() => createProject({ name: " " })).toThrow("Enter a name");
  expect(() => createProject({ name: "Beta", clientId: "missing" })).toThrow("client doesn't exist");

  const b = createProject({ name: "Beta" });
  expect(updateProject(b.id, { name: "ALPHA" }).name).toBe("ALPHA"); // same name, no client: fine
  expect(() => updateProject(b.id, { clientId: c.id })).toThrow("already exists"); // moving there would clash
  expect(updateProject(b.id, { name: "Beta" }).name).toBe("Beta");
  expect(updateProject(b.id, { name: "Beta" }).name).toBe("Beta"); // its own name is fine
  expect(() => updateProject(b.id, { clientId: "missing" })).toThrow("client doesn't exist");
  expect(() => updateProject("missing", { name: "Q" })).toThrow("doesn't exist");
  expect(updateProject(b.id, { clientId: c.id }).number).toBe(2); // moved: next number of that client

  expect(() => mergeProjects(a.id, a.id)).toThrow("two different");
  expect(() => mergeProjects(a.id, "missing")).toThrow("doesn't exist");
  removeProject(b.id);
  expect(() => removeProject(b.id)).toThrow("doesn't exist"); // already gone
});

test("the same project name under different clients is fine; a plain-name lookup then needs the key", () => {
  const one = createClient({ name: "Same One", code: "S1" });
  const two = createClient({ name: "Same Two", code: "S2" });
  const a = createProject({ name: "Website", clientId: one.id });
  const b = createProject({ name: "Website", clientId: two.id });
  expect(() => createProject({ name: "website", clientId: one.id })).toThrow("already exists"); // same client
  expect(() => findProjectByName("Website")).toThrow(/S1-1, S2-1/);
  expect(findProjectByName("S2-1")?.id).toBe(b.id);
  expect(findProjectByName("s1-1")?.id).toBe(a.id);
  expect(() => updateProject(b.id, { clientId: one.id })).toThrow("already exists");
});

test("removing a client keeps its projects, now without a client", () => {
  const c = createClient({ name: "Gone Co", code: "GC" });
  const p = createProject({ name: "Left over", clientId: c.id });
  removeClient(c.id);
  expect(listClients().some((x) => x.id === c.id)).toBe(false);
  expect(getProject(p.id)?.clientId).toBeNull();
  expect(() => removeClient(c.id)).toThrow("doesn't exist");
});

test("a project with entries is removed only on request, together with its entries", () => {
  const leftover = runningEntry();
  if (leftover) stopEntry(leftover.id, new Date());
  const p = createProject({ name: "Doomed" });
  const other = createProject({ name: "Survivor" });
  linkPath(p.id, "/doomed-repo");
  const hour = 3_600_000;
  const a = addEntry({
    projectId: p.id,
    startedAt: new Date(Date.now() - 4 * hour),
    endedAt: new Date(Date.now() - 3 * hour),
  });
  const b = addEntry({
    projectId: p.id,
    startedAt: new Date(Date.now() - 3 * hour),
    endedAt: new Date(Date.now() - 2 * hour),
  });
  const keep = addEntry({
    projectId: other.id,
    startedAt: new Date(Date.now() - 2 * hour),
    endedAt: new Date(Date.now() - hour),
  });
  deleteEntry(a.id); // deleted earlier
  const running = startEntry({ projectId: p.id, startedAt: new Date(Date.now() - 600_000) });

  expect(() => removeProject(p.id)).toThrow("has 2 entries");
  expect(getProject(p.id)?.deletedAt).toBeNull();

  removeProject(p.id, { withEntries: true });
  expect(getProject(p.id)?.deletedAt).toBeTruthy();
  expect(entryCount(p.id)).toBe(0);
  expect(getEntry(b.id)).toBeUndefined();
  expect(getEntry(running.id)).toBeUndefined();
  expect(runningEntry()).toBeUndefined(); // the deleted timer no longer runs
  expect(projectsForPath("/doomed-repo")).toEqual([]);
  expect(getEntry(keep.id)).toBeDefined(); // other projects are untouched

  expect(() => removeProject(p.id, { withEntries: true })).toThrow("doesn't exist");
});

test("the confirmation phrase ignores case and spaces", () => {
  expect(DELETE_PROJECT_PHRASE).toBe("delete project");
  expect(isDeleteProjectPhrase("  Delete Project ")).toBe(true);
  expect(isDeleteProjectPhrase("delete")).toBe(false);
  expect(isDeleteProjectPhrase(undefined)).toBe(false);
});

test("planned minutes: set, clear and validate", () => {
  const p = createProject({ name: "Budgeted", plannedMinutes: 600 });
  expect(p.plannedMinutes).toBe(600);
  expect(updateProject(p.id, { plannedMinutes: 90 }).plannedMinutes).toBe(90);
  expect(updateProject(p.id, { name: "Budgeted 2" }).plannedMinutes).toBe(90);
  expect(updateProject(p.id, { plannedMinutes: null }).plannedMinutes).toBeNull();
  expect(() => updateProject(p.id, { plannedMinutes: 0 })).toThrow(TrackError);
  expect(() => updateProject(p.id, { plannedMinutes: 1.5 })).toThrow(TrackError);
  expect(() => createProject({ name: "Too much", plannedMinutes: 1e9 })).toThrow(TrackError);
});

test("notes on a project and a client are trimmed, cleared with empty or null, and capped", () => {
  const c = createClient({ name: "Notes Co", code: "NC", notes: "  **hello**  " });
  expect(c.notes).toBe("**hello**");
  const p = createProject({ name: "Docs", clientId: c.id, notes: " - one\n- two " });
  expect(getProject(p.id)?.notes).toBe("- one\n- two");
  expect(createProject({ name: "Plain", clientId: c.id }).notes).toBeNull();

  expect(updateProject(p.id, { notes: "new" }).notes).toBe("new");
  expect(updateProject(p.id, { name: "Docs 2" }).notes).toBe("new"); // not touched when not given
  expect(updateProject(p.id, { notes: "   " }).notes).toBeNull();
  expect(updateProject(p.id, { notes: "again" }).notes).toBe("again");
  expect(updateProject(p.id, { notes: null }).notes).toBeNull();
  expect(updateClient(c.id, { notes: "x" }).notes).toBe("x");
  expect(updateClient(c.id, { notes: null }).notes).toBeNull(); // the CLI clears with null

  const tooLong = "a".repeat(10_001);
  expect(() => updateProject(p.id, { notes: tooLong })).toThrow("under 10,000 characters");
  expect(() => updateClient(c.id, { notes: tooLong })).toThrow("under 10,000 characters");
  expect(() => createProject({ name: "Big", notes: tooLong })).toThrow(TrackError);
  expect(updateProject(p.id, { notes: "a".repeat(10_000) }).notes).toHaveLength(10_000);
});
