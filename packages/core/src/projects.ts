import { type Client, entries, getDb, type Project, projectPaths, projects } from "@track/db";
import { and, desc, eq, inArray, isNull, max } from "drizzle-orm";

export type ProjectWithClient = Project & { client: Client | null };

const withClient = { client: true } as const;

/** Prefix of projects without a client: $TRACK_INTERNAL_PREFIX, default INT. */
export const internalPrefix = () => (process.env.TRACK_INTERNAL_PREFIX || "INT").toUpperCase();

/** Jira-style key: <client code>-<number>, e.g. MA-1 (INT-1 without a client). */
export const projectKey = (p: { number: number; client: { code: string | null } | null }) =>
  `${p.client?.code ?? internalPrefix()}-${p.number}`;

/** "MA-1 Site", for lists and messages. */
export const projectLabel = (p: ProjectWithClient) => `${projectKey(p)} ${p.name}`;

/** Next free number for a client (null = no client). Deleted projects keep theirs, so numbers are never reused. */
export function nextProjectNumber(clientId: string | null): number {
  const row = getDb()
    .select({ n: max(projects.number) })
    .from(projects)
    .where(clientId ? eq(projects.clientId, clientId) : isNull(projects.clientId))
    .get();
  return (row?.n ?? 0) + 1;
}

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

/** By key (MA-1), name or origin slug, case-insensitive. */
export function findProjectByName(name: string): ProjectWithClient | undefined {
  const lower = name.toLowerCase();
  return listProjects(true).find(
    (p) => projectKey(p).toLowerCase() === lower || p.name.toLowerCase() === lower || p.slug?.toLowerCase() === lower,
  );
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
    .values({
      name: input.name,
      number: nextProjectNumber(input.clientId ?? null),
      slug: input.slug ?? null,
      clientId: input.clientId ?? null,
      tags: input.tags ?? [],
    })
    .returning()
    .get();
}

export function updateProject(
  id: string,
  set: Partial<Pick<Project, "name" | "slug" | "clientId" | "tags" | "color" | "archived">>,
): Project {
  const db = getDb();
  // Moving to another client gives the project the next number there (its key changes).
  const moved =
    set.clientId !== undefined &&
    set.clientId !== db.select().from(projects).where(eq(projects.id, id)).get()?.clientId;
  const values = moved ? { ...set, number: nextProjectNumber(set.clientId ?? null) } : set;
  return db.update(projects).set(values).where(eq(projects.id, id)).returning().get();
}

/** Idempotent. Throws if the link isn't there afterwards (e.g. a stale unique index on `path` swallowed the insert). */
export function linkPath(projectId: string, path: string) {
  const db = getDb();
  db.insert(projectPaths).values({ projectId, path }).onConflictDoNothing().run();
  const linked = db
    .select({ id: projectPaths.id })
    .from(projectPaths)
    .where(and(eq(projectPaths.projectId, projectId), eq(projectPaths.path, path)))
    .get();
  if (!linked)
    throw new Error(`Could not link ${path} to the project. Check the project_paths indexes in the database.`);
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
