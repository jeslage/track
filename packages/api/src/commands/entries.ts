import {
  addEntry as coreAddEntry,
  deleteEntry as coreDeleteEntry,
  restoreEntry as coreRestoreEntry,
  durationMs,
  findProjectByName,
  getEntry,
  parseZonedInput,
  projectLabel,
  TrackError,
  toZonedInput,
  updateEntry,
  type Zone,
} from "@track/core";
import type { AddEntryInput, EditEntryInput, EntryIdInput } from "@track/shared/schemas";
import type { Ctx } from "../context";

/** A time typed in a form, read on the person's clock. The schema already checked its shape. */
const typed = (zone: Zone, value: string): Date => parseZonedInput(zone, value) ?? new Date(Number.NaN);

function projectOf(ref: string, ctx: Ctx) {
  const project = findProjectByName(ref, ctx.actor);
  if (!project) throw new TrackError(`No project '${ref}'.`, { code: "entry.noProject", params: { ref } });
  return project;
}

const gone = () => new TrackError("That entry doesn't exist.", { code: "entry.notFound" });

export function addEntry(input: AddEntryInput, ctx: Ctx): { project: string; durationMs: number } {
  const project = projectOf(input.project, ctx);
  const entry = coreAddEntry(
    {
      projectId: project.id,
      description: input.description,
      startedAt: typed(ctx.zone, input.start),
      endedAt: typed(ctx.zone, input.end),
    },
    ctx.actor,
  );
  return { project: projectLabel(project), durationMs: durationMs(entry) };
}

/**
 * Saves only what changed. The form works in whole minutes, so a time that still shows the same minute keeps
 * its seconds (opening and saving an entry must not move it).
 */
export function editEntry(input: EditEntryInput, ctx: Ctx): { project: string; changed: boolean } {
  const entry = getEntry(input.id, ctx.actor);
  if (!entry) throw gone();
  const set: Parameters<typeof updateEntry>[1] = {};

  const project = projectOf(input.project, ctx);
  if (project.id !== entry.projectId) set.projectId = project.id;
  if (input.description !== (entry.description ?? "")) set.description = input.description || null;
  if (input.start !== toZonedInput(ctx.zone, entry.startedAt))
    set.startedAt = typed(ctx.zone, input.start).toISOString();
  if (entry.endedAt) {
    if (!input.end) throw new TrackError("Enter an end time.", { code: "entry.needEnd" });
    if (input.end !== toZonedInput(ctx.zone, entry.endedAt)) set.endedAt = typed(ctx.zone, input.end).toISOString();
  }

  const label = projectLabel(entry.project);
  if (Object.keys(set).length === 0) return { project: label, changed: false };
  updateEntry(entry.id, set, ctx.actor);
  return { project: label, changed: true };
}

/** A soft delete; `restoreEntry` undoes it. */
export function deleteEntry(input: EntryIdInput, ctx: Ctx): { project: string; durationMs: number } {
  const entry = getEntry(input.id, ctx.actor);
  if (!entry) throw gone();
  coreDeleteEntry(entry.id, ctx.actor);
  return { project: projectLabel(entry.project), durationMs: durationMs(entry) };
}

export function restoreEntry(input: EntryIdInput, ctx: Ctx): { durationMs: number } {
  return { durationMs: durationMs(coreRestoreEntry(input.id, ctx.actor)) };
}
