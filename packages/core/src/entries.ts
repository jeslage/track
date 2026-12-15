import { type Entry, entries, getDb } from "@track/db";
import { and, desc, eq, gte, isNull, like, lt } from "drizzle-orm";
import { type Actor, assertCan } from "./actor";
import { TrackError } from "./errors";
import { getProject, type ProjectWithClient, projectLabel } from "./projects";
import { entryScope, ownsEntry } from "./scope";
import { insertRow, softDelete, updateRow } from "./store";

export type EntryWithProject = Entry & { project: ProjectWithClient };

const withProject = { project: { with: { client: true } } } as const;

/** The running timer. A timer is personal: a scoped actor only ever sees its own. */
export function runningEntry(actor?: Actor): EntryWithProject | undefined {
  return getDb()
    .query.entries.findFirst({
      where: and(isNull(entries.endedAt), isNull(entries.deletedAt), entryScope(actor, { mine: true })),
      with: withProject,
    })
    .sync();
}

/** The project an entry can be tracked on: it exists, isn't deleted and isn't archived. */
function assertTrackable(projectId: string, actor: Actor): ProjectWithClient {
  const project = getProject(projectId, actor); // a project the actor isn't assigned to doesn't exist for it
  if (!project || project.deletedAt) throw new TrackError("That project doesn't exist.", { code: "project.notFound" });
  // A project the server knows and this person was taken off (the device remembers what the server last said).
  if (
    actor.assigned !== "all" &&
    project.serverSeq !== null &&
    !actor.assigned.has(projectId) &&
    !actor.led.has(projectId)
  )
    throw new TrackError(`You aren't on ${projectLabel(project)} (any more). Ask whoever leads it.`, {
      code: "entry.notOnProject",
      params: { project: projectLabel(project) },
    });
  if (project.archived)
    throw new TrackError(`${projectLabel(project)} is archived.`, {
      code: "entry.projectArchived",
      params: { project: projectLabel(project) },
    });
  return project;
}

/**
 * An entry the actor may change: its own, or (for a scoped actor) one that doesn't exist, so nothing is revealed
 * about other people's entries. Deleted ones only with `deleted: "maybe"` (undo).
 */
function ownEntry(id: string, actor: Actor, what: "entry" | "timer", options: { deleted?: "maybe" } = {}): Entry {
  const current = getDb()
    .select()
    .from(entries)
    .where(and(eq(entries.id, id), options.deleted ? undefined : isNull(entries.deletedAt)))
    .get();
  if (!current || !ownsEntry(actor, current))
    throw new TrackError(`That ${what} doesn't exist.`, { code: `${what}.notFound` });
  return current;
}

/** Entries can't end before they start. */
function assertOrdered(startedAt: string, endedAt: string | null) {
  if (endedAt && new Date(endedAt) < new Date(startedAt))
    throw new TrackError("The end is before the start.", { code: "entry.endBeforeStart" });
}

export function startEntry(
  input: {
    projectId: string;
    description?: string;
    startedAt: Date;
    branch?: string;
  },
  actor?: Actor,
): Entry {
  const who = assertCan(actor, "entry:track");
  assertTrackable(input.projectId, who);
  const running = runningEntry(who);
  if (running)
    throw new TrackError(`Already tracking ${projectLabel(running.project)}. Stop it first.`, {
      code: "entry.alreadyTracking",
      params: { project: projectLabel(running.project) },
    });
  return insertRow(
    entries,
    {
      projectId: input.projectId,
      description: input.description || null,
      startedAt: input.startedAt.toISOString(),
      branch: input.branch ?? null,
    },
    undefined,
    who,
  );
}

/** A finished entry added by hand, e.g. `track add 1h30`. */
export function addEntry(
  input: {
    projectId: string;
    description?: string;
    startedAt: Date;
    endedAt: Date;
  },
  actor?: Actor,
): Entry {
  const who = assertCan(actor, "entry:track");
  assertTrackable(input.projectId, who);
  assertOrdered(input.startedAt.toISOString(), input.endedAt.toISOString());
  if (input.endedAt.getTime() > Date.now() + 1000)
    throw new TrackError("That would end in the future.", { code: "entry.endsInFuture" });
  const running = runningEntry(who);
  if (running && input.endedAt > new Date(running.startedAt))
    throw new TrackError(
      `That overlaps the running timer (${projectLabel(running.project)}). Stop it first or pick an earlier time.`,
      { code: "entry.overlapsRunning", params: { project: projectLabel(running.project) } },
    );
  return insertRow(
    entries,
    {
      projectId: input.projectId,
      description: input.description || null,
      startedAt: input.startedAt.toISOString(),
      endedAt: input.endedAt.toISOString(),
      source: "manual",
    },
    undefined,
    who,
  );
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

/** An entry by full id or unique id prefix (among the ones the actor may read). */
export function getEntry(idOrPrefix: string, actor?: Actor): EntryWithProject | undefined {
  const matches = getDb()
    .query.entries.findMany({
      where: and(like(entries.id, `${idOrPrefix}%`), isNull(entries.deletedAt), entryScope(actor)),
      with: withProject,
    })
    .sync();
  return matches.length === 1 ? matches[0] : undefined;
}

export function updateEntry(
  id: string,
  set: Partial<Pick<Entry, "projectId" | "description" | "startedAt" | "endedAt">>,
  actor?: Actor,
): Entry {
  const who = assertCan(actor, "entry:track");
  const current = ownEntry(id, who, "entry");
  if (set.projectId && set.projectId !== current.projectId) assertTrackable(set.projectId, who);
  if (set.endedAt && !current.endedAt)
    throw new TrackError("This entry is still running. Stop it first.", { code: "entry.stillRunning" });
  assertOrdered(set.startedAt ?? current.startedAt, set.endedAt ?? current.endedAt);
  if (!current.endedAt && set.startedAt && new Date(set.startedAt).getTime() > Date.now() + 1000)
    throw new TrackError("The start time is in the future.", { code: "entry.startInFuture" });
  return updateRow(entries, id, set);
}

export function deleteEntry(id: string, actor?: Actor) {
  const who = assertCan(actor, "entry:track");
  ownEntry(id, who, "entry", { deleted: "maybe" });
  softDelete(entries, id);
}

/** Undoes `deleteEntry`. A deleted running timer can't come back while another one runs. */
export function restoreEntry(id: string, actor?: Actor): Entry {
  const who = assertCan(actor, "entry:track");
  const db = getDb();
  const current = ownEntry(id, who, "entry", { deleted: "maybe" });
  if (!current.deletedAt) return current;
  if (!getProject(current.projectId, who))
    throw new TrackError("That entry's project isn't yours any more.", { code: "entry.projectNotYours" });
  const running = current.endedAt ? undefined : runningEntry(who);
  if (running)
    throw new TrackError(`Can't restore a running timer while ${projectLabel(running.project)} runs.`, {
      code: "entry.restoreWhileRunning",
      params: { project: projectLabel(running.project) },
    });
  return updateRow(entries, id, { deletedAt: null }, db);
}

export function stopEntry(id: string, endedAt: Date, actor?: Actor): Entry {
  const who = assertCan(actor, "entry:track");
  const current = ownEntry(id, who, "timer");
  if (current.endedAt) throw new TrackError("That timer is already stopped.", { code: "timer.alreadyStopped" });
  assertOrdered(current.startedAt, endedAt.toISOString());
  if (endedAt.getTime() > Date.now() + 1000)
    throw new TrackError("The stop time is in the future.", { code: "timer.stopInFuture" });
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
  },
  actor?: Actor,
): { started: Entry; stopped?: { entry: Entry; discarded: boolean } } {
  const who = assertCan(actor, "entry:track");
  return getDb().transaction(() => {
    const running = runningEntry(who);
    const stopped = running ? finishEntry(running.id, input.stopAt ?? input.startedAt, who) : undefined;
    return { started: startEntry(input, who), stopped };
  });
}

/**
 * Entries that started in [from, to), newest first (a running entry is included): the ones the actor may read, or
 * with `mine` only its own (a person's own day, as opposed to a team view).
 */
export function entriesBetween(
  from: Date,
  to: Date,
  actor?: Actor,
  options: { mine?: boolean } = {},
): EntryWithProject[] {
  return getDb()
    .query.entries.findMany({
      where: and(
        isNull(entries.deletedAt),
        gte(entries.startedAt, from.toISOString()),
        lt(entries.startedAt, to.toISOString()),
        entryScope(actor, options),
      ),
      with: withProject,
      orderBy: desc(entries.startedAt),
    })
    .sync();
}

/** Total tracked time of a project (a running timer counts up to now), counting the entries the actor may read. */
export function projectTotalMs(projectId: string, now = new Date(), actor?: Actor): number {
  return getDb()
    .select({ startedAt: entries.startedAt, endedAt: entries.endedAt })
    .from(entries)
    .where(and(eq(entries.projectId, projectId), isNull(entries.deletedAt), entryScope(actor)))
    .all()
    .reduce((sum, e) => sum + durationMs(e, now), 0);
}

export const durationMs = (e: Pick<Entry, "startedAt" | "endedAt">, now = new Date()) =>
  (e.endedAt ? new Date(e.endedAt) : now).getTime() - new Date(e.startedAt).getTime();
