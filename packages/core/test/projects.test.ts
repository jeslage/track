import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { createProject, linkPath, projectsForPath, mergeProjects, entryCount, removeProject, listProjects } =
  await import("../src/projects");
const { startEntry, stopEntry, getEntry, updateEntry } = await import("../src/entries");

test("a repo can be linked to several projects, most recently used first", () => {
  const a = createProject({ name: "Site" });
  const b = createProject({ name: "Shop" });
  linkPath(a.id, "/repo");
  linkPath(b.id, "/repo");
  linkPath(b.id, "/repo"); // idempotent
  expect(projectsForPath("/repo")).toHaveLength(2);

  const e = startEntry({ projectId: b.id, startedAt: new Date() });
  stopEntry(e.id, new Date());
  expect(projectsForPath("/repo")[0]!.name).toBe("Shop");
});

test("merge moves entries and links, remove hides the project", () => {
  const a = createProject({ name: "Old" });
  const b = createProject({ name: "New" });
  linkPath(a.id, "/old-repo");
  const e = startEntry({ projectId: a.id, startedAt: new Date() });
  stopEntry(e.id, new Date());
  mergeProjects(a.id, b.id);
  expect(entryCount(b.id)).toBe(1);
  expect(projectsForPath("/old-repo")[0]!.id).toBe(b.id);
  expect(listProjects().some((p) => p.id === a.id)).toBe(false);
  expect(() => removeProject(b.id)).toThrow("has 1 entries"); // entries stay: archive or merge instead
  const empty = createProject({ name: "Empty" });
  removeProject(empty.id);
  expect(listProjects().some((p) => p.id === empty.id)).toBe(false);
});

test("entries are found by id prefix and can be edited", () => {
  const p = createProject({ name: "P" });
  const e = startEntry({ projectId: p.id, startedAt: new Date() });
  stopEntry(e.id, new Date());
  updateEntry(e.id, { description: "fixed" });
  expect(getEntry(e.id.slice(0, 8))?.description).toBe("fixed");
});
