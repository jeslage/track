import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { createProject, removeProject } = await import("../src/projects");

test("projects get Jira-style keys that count per client", async () => {
  const { addClient, suggestClientCode, validateClientCode, removeClient, updateClient } = await import(
    "../src/clients"
  );
  const { projectKey, findProjectByName, getProject, updateProject } = await import("../src/projects");

  const mayer = addClient("Mayer GmbH");
  const acme = addClient("Acme");
  expect([mayer.code, acme.code]).toEqual(["MA", "AC"]);
  expect(suggestClientCode("Mayer Brothers")).toBe("MAY"); // MA is taken
  expect(validateClientCode("ma")).toContain("already used");
  expect(validateClientCode("x")).toContain("2-8");
  expect(validateClientCode("INT")).toContain("reserved");
  expect(validateClientCode("tüv")).toBeUndefined(); // umlauts are letters
  expect(suggestClientCode("Über Uns")).toBe("ÜB");

  const a = createProject({ name: "Site", clientId: mayer.id });
  const b = createProject({ name: "Shop", clientId: mayer.id });
  const c = createProject({ name: "App", clientId: acme.id });
  const d = createProject({ name: "Notes" });
  const key = (id: string) => projectKey(getProject(id)!);
  expect([key(a.id), key(b.id), key(c.id), key(d.id)]).toEqual(["MA-1", "MA-2", "AC-1", "INT-1"]);
  expect(findProjectByName("ma-2")?.name).toBe("Shop");

  // numbers are never reused, even after removing a project
  removeProject(b.id);
  expect(key(createProject({ name: "Blog", clientId: mayer.id }).id)).toBe("MA-3");

  // moving to another client renumbers there; renaming the client code changes keys
  updateProject(a.id, { clientId: acme.id });
  expect(key(a.id)).toBe("AC-2");
  updateClient(acme.id, { code: "ACM" });
  expect(key(a.id)).toBe("ACM-2");

  // removing a client moves its projects to the INT counter
  removeClient(acme.id);
  expect([key(a.id), key(c.id)].sort()).toEqual(["INT-2", "INT-3"]);
});
