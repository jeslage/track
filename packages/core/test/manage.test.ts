import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { addClient, createClient, listClients, removeClient, updateClient } = await import("../src/clients");
const { createProject, getProject, mergeProjects, projectKey, removeProject, updateProject } = await import(
  "../src/projects"
);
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
  const a = createProject({ name: "Alpha", clientId: c.id, tags: [" x", "x", "y "] });
  expect(a.tags).toEqual(["x", "y"]);

  expect(() => createProject({ name: "alpha" })).toThrow("already exists");
  expect(() => createProject({ name: " " })).toThrow("Enter a name");
  expect(() => createProject({ name: "Beta", clientId: "missing" })).toThrow("client doesn't exist");

  const b = createProject({ name: "Beta" });
  expect(() => updateProject(b.id, { name: "ALPHA" })).toThrow("already exists");
  expect(updateProject(b.id, { name: "Beta" }).name).toBe("Beta"); // its own name is fine
  expect(() => updateProject(b.id, { clientId: "missing" })).toThrow("client doesn't exist");
  expect(() => updateProject("missing", { name: "Q" })).toThrow("doesn't exist");
  expect(updateProject(b.id, { clientId: c.id }).number).toBe(2); // moved: next number of that client

  expect(() => mergeProjects(a.id, a.id)).toThrow("two different");
  expect(() => mergeProjects(a.id, "missing")).toThrow("doesn't exist");
  removeProject(b.id);
  expect(() => removeProject(b.id)).toThrow("doesn't exist"); // already gone
});

test("removing a client keeps its projects, now without a client", () => {
  const c = createClient({ name: "Gone Co", code: "GC" });
  const p = createProject({ name: "Left over", clientId: c.id });
  removeClient(c.id);
  expect(listClients().some((x) => x.id === c.id)).toBe(false);
  expect(getProject(p.id)?.clientId).toBeNull();
  expect(() => removeClient(c.id)).toThrow("doesn't exist");
});
