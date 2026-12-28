import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { clients, entries, getDb, projects } = await import("@track/db");
const { eq } = await import("drizzle-orm");
const { createClient, removeClient, updateClient } = await import("../src/clients");
const { addEntry, deleteEntry, updateEntry } = await import("../src/entries");
const { createProject, mergeProjects, removeProject, updateProject } = await import("../src/projects");

// Sync sends deletes as tombstones (the row stays, with deleted_at) and identifies rows by id. These pin that
// behavior as it is today, so changing it is a decision and not an accident.

const entryRow = (id: string) => getDb().select().from(entries).where(eq(entries.id, id)).get();
const projectRow = (id: string) => getDb().select().from(projects).where(eq(projects.id, id)).get();
const clientRow = (id: string) => getDb().select().from(clients).where(eq(clients.id, id)).get();
const tick = () => new Promise((r) => setTimeout(r, 5));
const done = (projectId: string, hoursAgo = 3) =>
  addEntry({
    projectId,
    startedAt: new Date(Date.now() - hoursAgo * 3_600_000),
    endedAt: new Date(Date.now() - (hoursAgo - 1) * 3_600_000),
  });

test("deleting keeps the row as a tombstone: same id, deleted_at set", () => {
  const client = createClient({ name: "Tomb client" });
  const project = createProject({ name: "Tomb project", clientId: client.id });
  const entry = done(project.id);

  deleteEntry(entry.id);
  removeProject(project.id, { withEntries: true });
  removeClient(client.id);

  for (const row of [entryRow(entry.id), projectRow(project.id), clientRow(client.id)]) {
    expect(row).toBeDefined();
    expect(row?.deletedAt).toBeTruthy();
  }
  expect(entryRow(entry.id)?.projectId).toBe(project.id); // the tombstone still points at its project
});

test("updates keep the id and created_at", async () => {
  const client = createClient({ name: "Identity client" });
  const project = createProject({ name: "Identity project", clientId: client.id });
  const entry = done(project.id);

  await tick();
  updateClient(client.id, { notes: "n" });
  updateProject(project.id, { color: "t" });
  updateEntry(entry.id, { description: "d" });

  for (const [before, after] of [
    [client, clientRow(client.id)],
    [project, projectRow(project.id)],
    [entry, entryRow(entry.id)],
  ] as const) {
    expect(after?.id).toBe(before.id);
    expect(after?.createdAt).toBe(before.createdAt);
  }
});

test("removing a project with entries keeps the deletion time of entries deleted earlier", async () => {
  const project = createProject({ name: "Earlier deletes" });
  const early = done(project.id, 4);
  const late = done(project.id, 2);

  deleteEntry(early.id);
  const earlyDeletedAt = entryRow(early.id)?.deletedAt;
  await tick();
  removeProject(project.id, { withEntries: true });

  expect(entryRow(early.id)?.deletedAt).toBe(earlyDeletedAt ?? "");
  expect(entryRow(late.id)?.deletedAt).toBeTruthy();
  expect(entryRow(late.id)?.deletedAt).not.toBe(earlyDeletedAt);
});

test("merging moves deleted entries along, so a tombstone never points at the removed project", () => {
  const from = createProject({ name: "Merge source" });
  const into = createProject({ name: "Merge target" });
  const alive = done(from.id, 4);
  const dead = done(from.id, 2);
  deleteEntry(dead.id);

  mergeProjects(from.id, into.id);

  expect(entryRow(alive.id)?.projectId).toBe(into.id);
  expect(entryRow(dead.id)?.projectId).toBe(into.id);
  expect(entryRow(dead.id)?.deletedAt).toBeTruthy();
  expect(projectRow(from.id)?.deletedAt).toBeTruthy();
});
