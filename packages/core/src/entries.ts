import { type Entry, entries, getDb } from "@track/db";
import { and, desc, eq, gte, isNull, like, lt } from "drizzle-orm";
import { type Actor, assertCan } from "./actor";
import { normalizeTags, TrackError } from "./errors";
import { getProject, type ProjectWithClient, projectLabel } from "./projects";
import { insertRow, softDelete, updateRow } from "./store";

export type EntryWithProject = Entry & { project: ProjectWithClient };

const withProject = { project: { with: { client: true } } } as const;

export function runningEntry(): EntryWithProject | undefined {
  return getDb()
    .query.entries.findFirst({
      where: and(isNull(entries.endedAt), isNull(entries.deletedAt)),
      with: withProject,
    })
    .sync();
}

/** The project an entry can be tracked on: it exists, isn't deleted and isn't archived. */
function assertTrackable(projectId: string): ProjectWithClient {
  const project = getProject(projectId);
  if (!project || project.deletedAt) throw new TrackError("That project doesn't exist.");
  if (project.archived) throw new TrackError(`${projectLabel(project)} is archived.`);
  return project;
}

/** Entries can't end before they start. */
function assertOrdered(startedAt: string, endedAt: string | null) {
  if (endedAt && new Date(endedAt) < new Date(startedAt)) throw new TrackError("The end is before the start.");
}

export function startEntry(
  input: {
    projectId: string;
    description?: string;
    startedAt: Date;
    branch?: string;
    tags?: string[];
  },
  actor?: Actor,
): Entry {
  assertCan(actor, "entry:track");
  assertTrackable(input.projectId);
  const running = runningEntry();
  if (running) throw new TrackError(`Already tracking ${projectLabel(running.project)}. Stop it first.`);
  return insertRow(entries, {
    projectId: input.projectId,
    description: input.description || null,
    startedAt: input.startedAt.toISOString(),
    branch: input.branch ?? null,
    tags: normalizeTags(input.tags),
  });
}

/** A finished entry added by hand, e.g. `track add 1h30`. */
export function addEntry(
  input: {
    projectId: string;
    description?: string;
    startedAt: Date;
    endedAt: Date;
    tags?: string[];
  },
  actor?: Actor,
): Entry {
  assertCan(actor, "entry:track");
  assertTrackable(input.projectId);
  assertOrdered(input.startedAt.toISOString(), input.endedAt.toISOString());
  if (input.endedAt.getTime() > Date.now() + 1000) throw new TrackError("That would end in the future.");
  const running = runningEntry();
  if (running && input.endedAt > new Date(running.startedAt))
    throw new TrackError(
      `That overlaps the running timer (${projectLabel(running.project)}). Stop it first or pick an earlier time.`,
    );
  return insertRow(entries, {
    projectId: input.projectId,
    description: input.description || null,
    startedAt: input.startedAt.toISOString(),
    endedAt: input.endedAt.toISOString(),
    tags: normalizeTags(input.tags),
    source: "manual",
  });
}

/** A timer running longer than this is probably forgotten: $TRACK_FORGOTTEN_HOURS, default 10. */
export function forgottenAfterMs(): number {
  const hours = Number(process.env.TRACK_FORGOTTEN_HOURS);
  return (hours > 0 ? hours : 10) * 3_600_000;
}

export const isForgotten = (e: Pick<Entry, "startedAt" | "endedAt">, now = new Date()) =>
  !e.endedAt && durationMs(e, now) > forgottenAfterMs();

/** Entries shorter than this are discarded when stopped: $TRACK_MIN_SECONDS, default 60 (0 keeps everything). */
export function minEntryMs(): number {
  const raw = process.env.TRACK_MIN_SECONDS;
  const seconds = raw === undefined || raw.trim() === "" ? Number.NaN : Number(raw);
  return (seconds >= 0 ? seconds : 60) * 1000;
}

/** An entry by full id or unique id prefix. */
export function getEntry(idOrPrefix: string): EntryWithProject | undefined {
  const matches = getDb()
    .query.entries.findMany({
      where: and(like(entries.id, `${idOrPrefix}%`), isNull(entries.deletedAt)),
      with: withProject,
    })
    .sync();
  return matches.length === 1 ? matches[0] : undefined;
}

export function updateEntry(
  id: string,
  set: Partial<Pick<Entry, "projectId" | "description" | "startedAt" | "endedAt" | "tags">>,
  actor?: Actor,
): Entry {
  assertCan(actor, "entry:track");
  const current = getDb()
    .select()
    .from(entries)
    .where(and(eq(entries.id, id), isNull(entries.deletedAt)))
    .get();
  if (!current) throw new TrackError("That entry doesn't exist.");
  if (set.projectId && set.projectId !== current.projectId) assertTrackable(set.projectId);
  if (set.endedAt && !current.endedAt) throw new TrackError("This entry is still running. Stop it first.");
  assertOrdered(set.startedAt ?? current.startedAt, set.endedAt ?? current.endedAt);
  const values = set.tags ? { ...set, tags: normalizeTags(set.tags) } : set;
  return updateRow(entries, id, values);
}

export function deleteEntry(id: string, actor?: Actor) {
  assertCan(actor, "entry:track");
  softDelete(entries, id);
}

/** Undoes `deleteEntry`. A deleted running timer can't come back while another one runs. */
export function restoreEntry(id: string, actor?: Actor): Entry {
  assertCan(actor, "entry:track");
  const db = getDb();
  const current = db.select().from(entries).where(eq(entries.id, id)).get();
  if (!current) throw new TrackError("That entry doesn't exist.");
  if (!current.deletedAt) return current;
  const running = current.endedAt ? undefined : runningEntry();
  if (running) throw new TrackError(`Can't restore a running timer while ${projectLabel(running.project)} runs.`);
  return updateRow(entries, id, { deletedAt: null }, db);
}

export function stopEntry(id: string, endedAt: Date, actor?: Actor): Entry {
  assertCan(actor, "entry:track");
  const current = getDb()
    .select()
    .from(entries)
    .where(and(eq(entries.id, id), isNull(entries.deletedAt)))
    .get();
  if (!current) throw new TrackError("That timer doesn't exist.");
  if (current.endedAt) throw new TrackError("That timer is already stopped.");
  assertOrdered(current.startedAt, endedAt.toISOString());
  if (endedAt.getTime() > Date.now() + 1000) throw new TrackError("The stop time is in the future.");
  return updateRow(entries, id, { endedAt: endedAt.toISOString() });
}

/** Stops an entry; one shorter than `minEntryMs()` is deleted instead (an accidental start). */
export function finishEntry(id: string, endedAt: Date, actor?: Actor): { entry: Entry; discarded: boolean } {
  const who = assertCan(actor, "entry:track");
  const entry = stopEntry(id, endedAt, who);
  const discarded = durationMs(entry) < minEntryMs();
  if (discarded) deleteEntry(id, who);
  return { entry, discarded };
}

/**
 * Starts a timer, first stopping the running one (at `stopAt`, default `startedAt`; short ones are discarded).
 * All or nothing: if the new timer is refused (archived project, …) the running one keeps running.
 */
export function switchEntry(
  input: {
    projectId: string;
    description?: string;
    startedAt: Date;
    stopAt?: Date;
    branch?: string;
    tags?: string[];
  },
  actor?: Actor,
): { started: Entry; stopped?: { entry: Entry; discarded: boolean } } {
  const who = assertCan(actor, "entry:track");
  return getDb().transaction(() => {
    const running = runningEntry();
    const stopped = running ? finishEntry(running.id, input.stopAt ?? input.startedAt, who) : undefined;
    return { started: startEntry(input, who), stopped };
  });
}

/** Entries that started in [from, to), newest first (a running entry is included). */
export function entriesBetween(from: Date, to: Date): EntryWithProject[] {
  return getDb()
    .query.entries.findMany({
      where: and(
        isNull(entries.deletedAt),
        gte(entries.startedAt, from.toISOString()),
        lt(entries.startedAt, to.toISOString()),
      ),
      with: withProject,
      orderBy: desc(entries.startedAt),
    })
    .sync();
}

/** Total tracked time of a project (a running timer counts up to now). */
export function projectTotalMs(projectId: string, now = new Date()): number {
  return getDb()
    .select({ startedAt: entries.startedAt, endedAt: entries.endedAt })
    .from(entries)
    .where(and(eq(entries.projectId, projectId), isNull(entries.deletedAt)))
    .all()
    .reduce((sum, e) => sum + durationMs(e, now), 0);
}

export const durationMs = (e: Pick<Entry, "startedAt" | "endedAt">, now = new Date()) =>
  (e.endedAt ? new Date(e.endedAt) : now).getTime() - new Date(e.startedAt).getTime();
