import { expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { clients, entries, getDb, projects } = await import("@track/db");
const { eq } = await import("drizzle-orm");
const { createClient, removeClient, updateClient } = await import("../src/clients");
const { deleteEntry, restoreEntry, startEntry, stopEntry, updateEntry } = await import("../src/entries");
const { createProject, mergeProjects, removeProject, updateProject } = await import("../src/projects");

// Sync needs every write to a synced table to bump `updated_at`. These tests pin that for each kind of write, whatever
// the implementation (drizzle's $onUpdateFn today, the store helpers in src/store.ts).

const entryStamp = (id: string) => getDb().select().from(entries).where(eq(entries.id, id)).get()?.updatedAt ?? "";
const projectStamp = (id: string) => getDb().select().from(projects).where(eq(projects.id, id)).get()?.updatedAt ?? "";
const clientStamp = (id: string) => getDb().select().from(clients).where(eq(clients.id, id)).get()?.updatedAt ?? "";
const tick = () => new Promise((r) => setTimeout(r, 5));

test("every entry write bumps updated_at", async () => {
  const p = createProject({ name: "Stamps" });
  const e = startEntry({ projectId: p.id, startedAt: new Date() });
  let last = entryStamp(e.id);
  expect(last).toBe(e.updatedAt);

  for (const write of [
    () => updateEntry(e.id, { description: "edited" }),
    () => stopEntry(e.id, new Date()),
    () => deleteEntry(e.id),
    () => restoreEntry(e.id),
  ]) {
    await tick();
    write();
    const next = entryStamp(e.id);
    expect(next > last).toBe(true);
    last = next;
  }
});

test("client and project updates bump updated_at", async () => {
  const c = createClient({ name: "Stamp client" });
  const p = createProject({ name: "Stamp project", clientId: c.id });

  await tick();
  updateClient(c.id, { notes: "hello" });
  expect(clientStamp(c.id) > c.updatedAt).toBe(true);

  await tick();
  updateProject(p.id, { color: "a" });
  expect(projectStamp(p.id) > p.updatedAt).toBe(true);
});

test("removing a project with entries bumps the project and its entries", async () => {
  const p = createProject({ name: "Doomed" });
  const e = startEntry({ projectId: p.id, startedAt: new Date() });
  stopEntry(e.id, new Date());
  const [projectBefore, entryBefore] = [projectStamp(p.id), entryStamp(e.id)];

  await tick();
  removeProject(p.id, { withEntries: true });
  expect(projectStamp(p.id) > projectBefore).toBe(true);
  expect(entryStamp(e.id) > entryBefore).toBe(true);
});

test("merging projects bumps the moved entries and the removed project", async () => {
  const from = createProject({ name: "Merge from" });
  const into = createProject({ name: "Merge into" });
  const e = startEntry({ projectId: from.id, startedAt: new Date() });
  stopEntry(e.id, new Date());
  const [fromBefore, entryBefore] = [projectStamp(from.id), entryStamp(e.id)];

  await tick();
  mergeProjects(from.id, into.id);
  expect(entryStamp(e.id) > entryBefore).toBe(true);
  expect(projectStamp(from.id) > fromBefore).toBe(true);
});

test("removing a client bumps the client and the projects that lose it", async () => {
  const c = createClient({ name: "Leaving client" });
  const p = createProject({ name: "Orphaned", clientId: c.id });
  const [clientBefore, projectBefore] = [clientStamp(c.id), projectStamp(p.id)];

  await tick();
  removeClient(c.id);
  expect(clientStamp(c.id) > clientBefore).toBe(true);
  expect(projectStamp(p.id) > projectBefore).toBe(true);
});

// All writes to the synced tables (clients, projects, entries) go through src/store.ts, the one place that will
// stamp server_seq, org and user. project_paths is device-local and may be written directly.
test("only store.ts writes to the synced tables", () => {
  const dir = join(import.meta.dirname, "../src");
  const offenders = readdirSync(dir)
    .filter((f) => f.endsWith(".ts") && f !== "store.ts")
    .filter((f) =>
      /\.(insert|update|delete)\(\s*(clients|projects|entries)\s*\)/.test(readFileSync(join(dir, f), "utf8")),
    );
  expect(offenders).toEqual([]);
});
