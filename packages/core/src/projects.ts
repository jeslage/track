import { type Client, clients, entries, getDb, type Project, projectPaths, projects } from "@track/db";
import { and, desc, eq, inArray, isNull, max, type SQL } from "drizzle-orm";
import { type Actor, assertCan } from "./actor";
import { normalizeTags, TrackError } from "./errors";
import { insertRow, softDelete, updateRow, updateWhere } from "./store";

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

/** A trimmed, non-empty project name no other project has (also not as a key or slug). */
function checkedProjectName(name: string, exceptProjectId?: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new TrackError("Enter a name.");
  const clash = findProjectByName(trimmed);
  if (clash && clash.id !== exceptProjectId) throw new TrackError(`Project '${clash.name}' already exists.`);
  return trimmed;
}

function assertClientExists(clientId: string) {
  const client = getDb()
    .select({ id: clients.id })
    .from(clients)
    .where(and(eq(clients.id, clientId), isNull(clients.deletedAt)))
    .get();
  if (!client) throw new TrackError("That client doesn't exist.");
}

const activeProject = (id: string) => {
  const project = getProject(id);
  return project && !project.deletedAt ? project : undefined;
};

export const MAX_PLANNED_MINUTES = 99_999 * 60;

/** A budget is null (none) or a whole number of minutes between 1 and `MAX_PLANNED_MINUTES`. */
export function checkedPlannedMinutes(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (!Number.isInteger(value) || value < 1 || value > MAX_PLANNED_MINUTES)
    throw new TrackError("Planned hours must be more than 0 and less than 100000.");
  return value;
}

export function createProject(
  input: {
    name: string;
    slug?: string;
    clientId?: string;
    tags?: string[];
    plannedMinutes?: number | null;
  },
  actor?: Actor,
): Project {
  assertCan(actor, "project:create");
  const name = checkedProjectName(input.name);
  const plannedMinutes = checkedPlannedMinutes(input.plannedMinutes);
  if (input.clientId) assertClientExists(input.clientId);
  return insertRow(projects, {
    name,
    number: nextProjectNumber(input.clientId ?? null),
    slug: input.slug ?? null,
    clientId: input.clientId ?? null,
    tags: normalizeTags(input.tags),
    plannedMinutes,
  });
}

export function updateProject(
  id: string,
  set: Partial<Pick<Project, "name" | "slug" | "clientId" | "tags" | "color" | "archived" | "plannedMinutes">>,
  actor?: Actor,
): Project {
  assertCan(actor, "project:update");
  if (!activeProject(id)) throw new TrackError("That project doesn't exist.");
  if (set.name !== undefined) set = { ...set, name: checkedProjectName(set.name, id) };
  if (set.clientId) assertClientExists(set.clientId);
  if (set.tags) set = { ...set, tags: normalizeTags(set.tags) };
  if (set.plannedMinutes !== undefined) set = { ...set, plannedMinutes: checkedPlannedMinutes(set.plannedMinutes) };
  const db = getDb();
  // Moving to another client gives the project the next number there (its key changes).
  const moved =
    set.clientId !== undefined &&
    set.clientId !== db.select().from(projects).where(eq(projects.id, id)).get()?.clientId;
  const values = moved ? { ...set, number: nextProjectNumber(set.clientId ?? null) } : set;
  return updateRow(projects, id, values, db);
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

/** What a user types to confirm deleting a project together with its entries (`removeProject` with `withEntries`). */
export const DELETE_PROJECT_PHRASE = "delete project";

/** Whether `typed` is the confirmation phrase (ignores case and surrounding spaces). */
export const isDeleteProjectPhrase = (typed: string | undefined | null) =>
  (typed ?? "").trim().toLowerCase() === DELETE_PROJECT_PHRASE;

/**
 * Removes a project. One with entries is refused (archive or merge it) unless `withEntries` is set, which deletes
 * its entries along with it. All soft deletes; entries deleted earlier keep their original deletion time.
 */
export function removeProject(id: string, options: { withEntries?: boolean } = {}, actor?: Actor) {
  assertCan(actor, "project:delete");
  const project = activeProject(id);
  if (!project) throw new TrackError("That project doesn't exist.");
  const n = entryCount(id);
  if (n && !options.withEntries)
    throw new TrackError(`${project.name} has ${n} entries. Archive it or merge it into another project.`);
  const now = new Date().toISOString();
  getDb().transaction((tx) => {
    if (n)
      updateWhere(entries, and(eq(entries.projectId, id), isNull(entries.deletedAt)) as SQL, { deletedAt: now }, tx);
    tx.delete(projectPaths).where(eq(projectPaths.projectId, id)).run();
    softDelete(projects, id, now, tx);
  });
}

/** Moves entries and directory links of `from` onto `into`, then removes `from`. */
export function mergeProjects(from: string, into: string, actor?: Actor) {
  assertCan(actor, "project:update");
  assertCan(actor, "project:delete");
  if (from === into) throw new TrackError("Pick two different projects.");
  if (!activeProject(from) || !activeProject(into)) throw new TrackError("That project doesn't exist.");
  const db = getDb();
  db.transaction((tx) => {
    updateWhere(entries, eq(entries.projectId, from), { projectId: into }, tx);
    for (const path of pathsOf(from))
      tx.insert(projectPaths).values({ projectId: into, path }).onConflictDoNothing().run();
    tx.delete(projectPaths).where(eq(projectPaths.projectId, from)).run();
    softDelete(projects, from, undefined, tx);
  });
}
