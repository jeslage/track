import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { LOCAL_ACTOR, addEntry, createClient, createProject } = await import("@track/core");
const { getCapabilities, getClientTree, getEntries, getProjects } = await import("../src/queries");

test("the local user can do everything", () => {
  expect(getCapabilities(LOCAL_ACTOR)).toMatchObject({
    canTrack: true,
    canCreateProject: true,
    canManageClients: true,
  });
});

test("the client tree nests projects with their tracked time, and the entries come back newest first", () => {
  const client = createClient({ name: "Acme", code: "AC" });
  const project = createProject({ name: "Site", clientId: client.id });
  const hour = 3_600_000;
  const t0 = Date.now() - 5 * hour;
  addEntry({ projectId: project.id, startedAt: new Date(t0), endedAt: new Date(t0 + hour) });
  addEntry({ projectId: project.id, startedAt: new Date(t0 + 2 * hour), endedAt: new Date(t0 + 3 * hour) });

  const acme = getClientTree(LOCAL_ACTOR).find((c) => c.id === client.id);
  expect(acme?.projects.map((p) => [p.key, p.entries, p.totalMs])).toEqual([["AC-1", 2, 2 * hour]]);

  const entries = getEntries(LOCAL_ACTOR);
  expect(entries.map((e) => e.startedAt)).toEqual([...entries.map((e) => e.startedAt)].sort().reverse());
  expect(entries.every((e) => e.own && e.person === null)).toBe(true);
  expect(getProjects(LOCAL_ACTOR).map((p) => p.client)).toContain("Acme");
});

test("everything a query returns survives JSON, which the transports rely on", () => {
  const tree = getClientTree(LOCAL_ACTOR);
  expect(JSON.parse(JSON.stringify(tree))).toEqual(tree);
});
