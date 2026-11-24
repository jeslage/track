import { type Entry, entries, getDb } from "@track/db";
import { and, desc, eq, gte, isNull, like, lt } from "drizzle-orm";
import type { ProjectWithClient } from "./projects";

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

export function startEntry(input: {
  projectId: string;
  description?: string;
  startedAt: Date;
  branch?: string;
  tags?: string[];
}): Entry {
  return getDb()
    .insert(entries)
    .values({
      projectId: input.projectId,
      description: input.description || null,
      startedAt: input.startedAt.toISOString(),
      branch: input.branch ?? null,
      tags: input.tags ?? [],
    })
    .returning()
    .get();
}

/** A finished entry added by hand, e.g. `track add 1h30`. */
export function addEntry(input: {
  projectId: string;
  description?: string;
  startedAt: Date;
  endedAt: Date;
  tags?: string[];
}): Entry {
  return getDb()
    .insert(entries)
    .values({
      projectId: input.projectId,
      description: input.description || null,
      startedAt: input.startedAt.toISOString(),
      endedAt: input.endedAt.toISOString(),
      tags: input.tags ?? [],
      source: "manual",
    })
    .returning()
    .get();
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
): Entry {
  return getDb().update(entries).set(set).where(eq(entries.id, id)).returning().get();
}

export function deleteEntry(id: string) {
  getDb().update(entries).set({ deletedAt: new Date().toISOString() }).where(eq(entries.id, id)).run();
}

export function stopEntry(id: string, endedAt: Date): Entry {
  return getDb().update(entries).set({ endedAt: endedAt.toISOString() }).where(eq(entries.id, id)).returning().get();
}

/** Stops an entry; one shorter than `minEntryMs()` is deleted instead (an accidental start). */
export function finishEntry(id: string, endedAt: Date): { entry: Entry; discarded: boolean } {
  const entry = stopEntry(id, endedAt);
  const discarded = durationMs(entry) < minEntryMs();
  if (discarded) deleteEntry(id);
  return { entry, discarded };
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

export const durationMs = (e: Pick<Entry, "startedAt" | "endedAt">, now = new Date()) =>
  (e.endedAt ? new Date(e.endedAt) : now).getTime() - new Date(e.startedAt).getTime();
