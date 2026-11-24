import { type Client, entries, getDb, type Project, projectPaths, projects } from "@track/db";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";

export type ProjectWithClient = Project & { client: Client | null };

const withClient = { client: true } as const;

export function getProject(id: string): ProjectWithClient | undefined {
  return getDb()
    .query.projects.findFirst({ where: eq(projects.id, id), with: withClient })
    .sync();
}

export function listProjects(includeArchived = false): ProjectWithClient[] {
  return getDb()
    .query.projects.findMany({
      where: and(isNull(projects.deletedAt), includeArchived ? undefined : isNull(projects.archived)),
      with: withClient,
      orderBy: projects.name,
    })
    .sync();
}

/** By name or origin slug, case-insensitive. */
export function findProjectByName(name: string): ProjectWithClient | undefined {
  const lower = name.toLowerCase();
  return listProjects(true).find((p) => p.name.toLowerCase() === lower || p.slug?.toLowerCase() === lower);
}

/** Last time something was tracked on each project (ISO), for ordering and preselecting pickers. */
function lastUsed(ids: string[]): Map<string, string> {
  if (!ids.length) return new Map();
  const rows = getDb()
    .select({ projectId: entries.projectId, startedAt: entries.startedAt })
    .from(entries)
    .where(and(inArray(entries.projectId, ids), isNull(entries.deletedAt)))
    .orderBy(desc(entries.startedAt))
    .all();
  const map = new Map<string, string>();
  for (const r of rows) if (!map.has(r.projectId)) map.set(r.projectId, r.startedAt);
  return map;
}

/** Most recently used first. */
function byRecency(list: ProjectWithClient[]): ProjectWithClient[] {
  const used = lastUsed(list.map((p) => p.id));
  return [...list].sort(
    (a, b) => (used.get(b.id) ?? "").localeCompare(used.get(a.id) ?? "") || a.name.localeCompare(b.name),
  );
}

/** Projects linked to a directory, most recently used first. */
export function projectsForPath(path: string): ProjectWithClient[] {
  const ids = getDb()
    .select({ id: projectPaths.projectId })
    .from(projectPaths)
    .where(eq(projectPaths.path, path))
    .all();
  return byRecency(
    ids.map((r) => getProject(r.id)).filter((p): p is ProjectWithClient => !!p && !p.deletedAt && !p.archived),
  );
}

/** Projects of the same git origin (e.g. another clone of the repo), most recently used first. */
export function projectsForSlug(slug: string): ProjectWithClient[] {
  return byRecency(listProjects().filter((p) => p.slug === slug));
}

export function pathsOf(projectId: string): string[] {
  return getDb()
    .select()
    .from(projectPaths)
    .where(eq(projectPaths.projectId, projectId))
    .all()
    .map((r) => r.path);
}

export function createProject(input: { name: string; slug?: string; clientId?: string; tags?: string[] }): Project {
  return getDb()
    .insert(projects)
    .values({ name: input.name, slug: input.slug ?? null, clientId: input.clientId ?? null, tags: input.tags ?? [] })
    .returning()
    .get();
}

export function updateProject(
  id: string,
  set: Partial<Pick<Project, "name" | "slug" | "clientId" | "tags" | "color" | "archived">>,
): Project {
  return getDb().update(projects).set(set).where(eq(projects.id, id)).returning().get();
}

export function linkPath(projectId: string, path: string) {
  getDb().insert(projectPaths).values({ projectId, path }).onConflictDoNothing().run();
}

export function unlinkPath(projectId: string, path: string) {
  getDb()
    .delete(projectPaths)
    .where(and(eq(projectPaths.projectId, projectId), eq(projectPaths.path, path)))
    .run();
}

export const entryCount = (projectId: string): number =>
  getDb()
    .select({ id: entries.id })
    .from(entries)
    .where(and(eq(entries.projectId, projectId), isNull(entries.deletedAt)))
    .all().length;

export function removeProject(id: string) {
  const db = getDb();
  db.delete(projectPaths).where(eq(projectPaths.projectId, id)).run();
  db.update(projects).set({ deletedAt: new Date().toISOString() }).where(eq(projects.id, id)).run();
}

/** Moves entries and directory links of `from` onto `into`, then removes `from`. */
export function mergeProjects(from: string, into: string) {
  const db = getDb();
  db.transaction((tx) => {
    tx.update(entries).set({ projectId: into }).where(eq(entries.projectId, from)).run();
    for (const path of pathsOf(from))
      tx.insert(projectPaths).values({ projectId: into, path }).onConflictDoNothing().run();
    tx.delete(projectPaths).where(eq(projectPaths.projectId, from)).run();
    tx.update(projects).set({ deletedAt: new Date().toISOString() }).where(eq(projects.id, from)).run();
  });
}
