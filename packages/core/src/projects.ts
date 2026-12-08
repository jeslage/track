import {
  type Client,
  clientMembers,
  clients,
  entries,
  getDb,
  type Project,
  projectMembers,
  projectPaths,
  projects,
} from "@track/db";
import { and, desc, eq, inArray, isNull, max, type SQL } from "drizzle-orm";
import { type Actor, assertCan, assertCanCreateProject } from "./actor";
import { redeliver } from "./assignments";
import { checkedNotes, checkedProperties, TrackError } from "./errors";
import { MAX_RATE_CENTS, type Property } from "./pure";
import { entryScope, orgWide, projectScope } from "./scope";
import { insertRow, renumber, softDelete, updateRow, updateWhere } from "./store";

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
export function nextProjectNumber(clientId: string | null, orgId?: string | null): number {
  const row = getDb()
    .select({ n: max(projects.number) })
    .from(projects)
    .where(
      and(
        clientId ? eq(projects.clientId, clientId) : isNull(projects.clientId),
        orgId ? eq(projects.orgId, orgId) : undefined,
      ),
    )
    .get();
  return (row?.n ?? 0) + 1;
}

/** A project by id; a scoped actor only gets the ones it may see. */
export function getProject(id: string, actor?: Actor): ProjectWithClient | undefined {
  return getDb()
    .query.projects.findFirst({ where: and(eq(projects.id, id), projectScope(actor)), with: withClient })
    .sync();
}

export function listProjects(includeArchived = false, actor?: Actor): ProjectWithClient[] {
  return getDb()
    .query.projects.findMany({
      where: and(
        isNull(projects.deletedAt),
        includeArchived ? undefined : isNull(projects.archived),
        projectScope(actor),
      ),
      with: withClient,
      orderBy: projects.name,
    })
    .sync();
}

/**
 * By key (MA-1), name or origin slug, case-insensitive. A key or slug wins; a name that several projects share (the
 * same name under different clients) is ambiguous and throws, naming the keys to use instead.
 */
export function findProjectByName(name: string, actor?: Actor): ProjectWithClient | undefined {
  const lower = name.toLowerCase();
  const all = listProjects(true, actor);
  const exact = all.find((p) => projectKey(p).toLowerCase() === lower || p.slug?.toLowerCase() === lower);
  if (exact) return exact;
  const named = all.filter((p) => p.name.toLowerCase() === lower);
  if (named.length > 1)
    throw new TrackError(
      `Several projects are called '${name}': ${named.map((p) => projectKey(p)).join(", ")}. Use the key (e.g. -p ${projectKey(named[0])}).`,
      {
        code: "project.ambiguous",
        params: { name, keys: named.map((p) => projectKey(p)).join(", "), example: projectKey(named[0]) },
      },
    );
  return named[0];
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

/**
 * A trimmed, non-empty project name that is free under that client (names are unique per client, and among projects
 * without one), and is no other project's key or slug, whichever client it is under.
 */
function checkedProjectName(name: string, clientId: string | null, actor: Actor, exceptProjectId?: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new TrackError("Enter a name.", { code: "name.required" });
  const lower = trimmed.toLowerCase();
  // never the stored name in the message: it may be one this person can't see
  const clash = listProjects(true, orgWide(actor)).find(
    (p) =>
      p.id !== exceptProjectId &&
      (projectKey(p).toLowerCase() === lower ||
        p.slug?.toLowerCase() === lower ||
        (p.clientId === clientId && p.name.toLowerCase() === lower)),
  );
  if (clash)
    throw new TrackError(`A project called '${trimmed}' already exists.`, {
      code: "project.nameTaken",
      params: { name: trimmed },
    });
  return trimmed;
}

function assertClientExists(clientId: string, actor: Actor) {
  const client = getDb()
    .select({ id: clients.id })
    .from(clients)
    .where(
      and(
        eq(clients.id, clientId),
        isNull(clients.deletedAt),
        actor.userId !== null && actor.orgId ? eq(clients.orgId, actor.orgId) : undefined,
      ),
    )
    .get();
  if (!client) throw new TrackError("That client doesn't exist.", { code: "client.notFound" });
}

const activeProject = (id: string, actor: Actor) => {
  const project = getProject(id, actor);
  return project && !project.deletedAt ? project : undefined;
};

export const MAX_PLANNED_MINUTES = 99_999 * 60;

/** A budget is null (none) or a whole number of minutes between 1 and `MAX_PLANNED_MINUTES`. */
export function checkedPlannedMinutes(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (!Number.isInteger(value) || value < 1 || value > MAX_PLANNED_MINUTES)
    throw new TrackError("Planned hours must be more than 0 and less than 100000.", { code: "project.plannedRange" });
  return value;
}

/** A rate is null (use the client's) or whole cents between 1 and `MAX_RATE_CENTS`. */
export function checkedRateCents(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (!Number.isInteger(value) || value < 1 || value > MAX_RATE_CENTS)
    throw new TrackError("A rate must be more than 0 and less than 100000 per hour.", { code: "rate.range" });
  return value;
}

/** A project's own rate is in its client's currency, so it needs a client that has one. */
function assertRateHasCurrency(rateCents: number | null, clientId: string | null | undefined) {
  if (rateCents === null) return;
  const client = clientId ? getDb().select().from(clients).where(eq(clients.id, clientId)).get() : undefined;
  if (!client?.currency)
    throw new TrackError("Give the client a currency before setting a project rate.", {
      code: "project.rateNeedsCurrency",
    });
}

export function createProject(
  input: {
    name: string;
    slug?: string;
    clientId?: string;
    plannedMinutes?: number | null;
    rateCents?: number | null;
    billable?: boolean;
    properties?: Property[];
    notes?: string | null;
  },
  actor?: Actor,
): Project {
  const who = assertCanCreateProject(actor, input.clientId);
  const name = checkedProjectName(input.name, input.clientId ?? null, who);
  const plannedMinutes = checkedPlannedMinutes(input.plannedMinutes);
  const rateCents = checkedRateCents(input.rateCents);
  if (input.clientId) assertClientExists(input.clientId, who);
  assertRateHasCurrency(rateCents, input.clientId);
  return getDb().transaction((tx) => {
    const project = insertRow(
      projects,
      {
        name,
        number: nextProjectNumber(input.clientId ?? null, who.userId !== null ? who.orgId : null),
        slug: input.slug ?? null,
        clientId: input.clientId ?? null,
        plannedMinutes,
        rateCents,
        billable: input.billable ?? true,
        properties: checkedProperties(input.properties),
        notes: checkedNotes(input.notes),
      },
      tx,
      who,
    );
    // Whoever can't reach every project anyway leads the one they made (owners and admins need no row), in the same
    // transaction so a pull can't see the project before its lead.
    if (who.userId !== null && who.assigned !== "all")
      tx.insert(projectMembers).values({ projectId: project.id, userId: who.userId, role: "lead" }).run();
    return project;
  });
}

export function updateProject(
  id: string,
  set: Partial<
    Pick<
      Project,
      | "name"
      | "slug"
      | "clientId"
      | "color"
      | "archived"
      | "plannedMinutes"
      | "rateCents"
      | "billable"
      | "properties"
      | "notes"
    >
  >,
  actor?: Actor,
): Project {
  const who = assertCan(actor, "project:update", { projectId: id });
  if (!activeProject(id, who)) throw new TrackError("That project doesn't exist.", { code: "project.notFound" });
  // The name must be free under the client the project ends up under (a move alone can make it clash).
  const current = activeProject(id, who);
  if (set.name !== undefined || set.clientId !== undefined) {
    const client = set.clientId !== undefined ? set.clientId : (current?.clientId ?? null);
    const checked = checkedProjectName(set.name ?? current?.name ?? "", client, who, id);
    if (set.name !== undefined) set = { ...set, name: checked };
  }
  if (set.clientId) assertClientExists(set.clientId, who);
  if (set.properties !== undefined) set = { ...set, properties: checkedProperties(set.properties) };
  if (set.notes !== undefined) set = { ...set, notes: checkedNotes(set.notes) };
  if (set.plannedMinutes !== undefined) set = { ...set, plannedMinutes: checkedPlannedMinutes(set.plannedMinutes) };
  if (set.rateCents !== undefined) set = { ...set, rateCents: checkedRateCents(set.rateCents) };
  const db = getDb();
  // Moving to another client gives the project the next number there (its key changes).
  const moved =
    set.clientId !== undefined &&
    set.clientId !== db.select().from(projects).where(eq(projects.id, id)).get()?.clientId;
  // A project can only be moved where its mover could have created it.
  if (moved) assertCanCreateProject(who, set.clientId);
  const targetClient = set.clientId !== undefined ? set.clientId : activeProject(id, who)?.clientId;
  const targetRate = set.rateCents !== undefined ? set.rateCents : (activeProject(id, who)?.rateCents ?? null);
  if (set.rateCents !== undefined || moved) assertRateHasCurrency(targetRate, targetClient);
  const values = moved
    ? { ...set, number: nextProjectNumber(set.clientId ?? null, who.userId !== null ? who.orgId : null) }
    : set;
  return db.transaction((tx) => {
    const oldClient = tx.select({ id: projects.clientId }).from(projects).where(eq(projects.id, id)).get()?.id;
    const updated = updateRow(projects, id, values, tx);
    if (moved) {
      // Those who reached it only through the old client keep the time they tracked on it.
      keepTimeOfClientPeople(tx, id, workersOn(tx, id), oldClient, set.clientId ?? null);
    }
    // The project's members only get the clients of their projects, so the new client has to be sent to them again.
    if (moved && set.clientId) renumber(clients, eq(clients.id, set.clientId), tx);
    return updated;
  });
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

/** Live entries of a project (with an actor, only the ones it may read). */
export const entryCount = (projectId: string, actor?: Actor): number =>
  getDb()
    .select({ id: entries.id })
    .from(entries)
    .where(and(eq(entries.projectId, projectId), isNull(entries.deletedAt), entryScope(actor)))
    .all().length;

/**
 * Removes a project. One with entries is refused (archive or merge it) unless `withEntries` is set, which deletes
 * its entries along with it. All soft deletes; entries deleted earlier keep their original deletion time.
 */
export function removeProject(id: string, options: { withEntries?: boolean } = {}, actor?: Actor) {
  const who = assertCan(actor, "project:delete");
  const project = activeProject(id, who);
  if (!project) throw new TrackError("That project doesn't exist.", { code: "project.notFound" });
  const n = entryCount(id); // everyone's: removing a project affects all of them
  if (n && !options.withEntries)
    throw new TrackError(`${project.name} has ${n} entries. Archive it or merge it into another project.`, {
      code: "project.hasEntries",
      params: { name: project.name, count: n },
    });
  const now = new Date().toISOString();
  getDb().transaction((tx) => {
    if (n)
      updateWhere(entries, and(eq(entries.projectId, id), isNull(entries.deletedAt)) as SQL, { deletedAt: now }, tx);
    tx.delete(projectPaths).where(eq(projectPaths.projectId, id)).run();
    softDelete(projects, id, now, tx);
  });
}

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

/** Everyone with a live entry on the project (the people a move must not cut off from their own time). */
export function workersOn(tx: Tx, projectId: string): Set<string | null> {
  return new Set(
    tx
      .selectDistinct({ userId: entries.userId })
      .from(entries)
      .where(and(eq(entries.projectId, projectId), isNull(entries.deletedAt)))
      .all()
      .map((r) => r.userId),
  );
}

/**
 * A project that changes client (a move, or a merge into one under another client) would cut off people who reached it
 * only through the old client, and with it their own time. Those among `workers` (people with entries on it) whom the
 * new client doesn't cover get a member row on `projectId` and it is sent to them again. The rest of the old client's
 * people, and its leads, simply stop reaching it.
 */
export function keepTimeOfClientPeople(
  tx: Tx,
  projectId: string,
  workers: Set<string | null>,
  fromClient: string | null | undefined,
  intoClient: string | null | undefined,
) {
  if (!fromClient || fromClient === intoClient) return;
  const covered = new Set(
    intoClient
      ? tx
          .select({ userId: clientMembers.userId })
          .from(clientMembers)
          .where(eq(clientMembers.clientId, intoClient))
          .all()
          .map((r) => r.userId)
      : [],
  );
  for (const t of tx.select().from(clientMembers).where(eq(clientMembers.clientId, fromClient)).all()) {
    if (!t.userId || !workers.has(t.userId) || covered.has(t.userId)) continue;
    tx.insert(projectMembers).values({ projectId, userId: t.userId, role: "member" }).onConflictDoNothing().run();
    redeliver(t.userId, [projectId], tx);
  }
}

/** Moves entries and directory links of `from` onto `into`, then removes `from`. */
export function mergeProjects(from: string, into: string, actor?: Actor) {
  const who = assertCan(actor, "project:update");
  assertCan(who, "project:delete");
  if (from === into) throw new TrackError("Pick two different projects.", { code: "project.mergeSame" });
  if (!activeProject(from, who) || !activeProject(into, who))
    throw new TrackError("That project doesn't exist.", { code: "project.notFound" });
  const db = getDb();
  db.transaction((tx) => {
    const movers = new Set(
      tx
        .selectDistinct({ userId: entries.userId })
        .from(entries)
        .where(eq(entries.projectId, from))
        .all()
        .map((r) => r.userId),
    );
    updateWhere(entries, eq(entries.projectId, from), { projectId: into }, tx);
    for (const path of pathsOf(from))
      tx.insert(projectPaths).values({ projectId: into, path }).onConflictDoNothing().run();
    tx.delete(projectPaths).where(eq(projectPaths.projectId, from)).run();
    softDelete(projects, from, undefined, tx);
    // People who worked on `from` now have their entries on `into`: they have to be on it to get them.
    for (const t of tx.select().from(projectMembers).where(eq(projectMembers.projectId, from)).all()) {
      tx.insert(projectMembers)
        .values({ projectId: into, userId: t.userId, role: "member" })
        .onConflictDoNothing()
        .run();
      redeliver(t.userId, [into], tx);
    }
    // Whoever reached `from` only through its client and has entries there moves with them.
    const fromClient = tx.select({ id: projects.clientId }).from(projects).where(eq(projects.id, from)).get()?.id;
    const intoClient = tx.select({ id: projects.clientId }).from(projects).where(eq(projects.id, into)).get()?.id;
    keepTimeOfClientPeople(tx, into, movers, fromClient, intoClient);
  });
}
