"use server";

import {
  type Actor,
  addEntry,
  deleteEntry,
  durationMs,
  findProjectByName,
  formatDuration,
  getEntry,
  normalizeTags,
  parseZonedInput,
  projectLabel,
  restoreEntry,
  TrackError,
  toZonedInput,
  updateEntry,
  type Zone,
} from "@track/core";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/lib/actions/run";
import {
  type AddEntryInput,
  addEntryInput,
  type EditEntryInput,
  type EntryIdInput,
  editEntryInput,
  entryIdInput,
} from "@/lib/schemas";

type Done = { message: string };

/** A time typed in the form, read on the person's clock. The schema already checked its shape. */
function typed(zone: Zone, value: string): Date {
  return parseZonedInput(zone, value) ?? new Date(Number.NaN);
}

function projectOf(ref: string, actor: Actor) {
  const project = findProjectByName(ref, actor);
  if (!project) throw new TrackError(`No project '${ref}'.`);
  return project;
}

export async function addEntryAction(input: AddEntryInput): Promise<ActionResult<Done>> {
  return runAction(addEntryInput, input, (v, actor, zone) => {
    const project = projectOf(v.project, actor);
    const entry = addEntry(
      {
        projectId: project.id,
        description: v.description,
        startedAt: typed(zone, v.start),
        endedAt: typed(zone, v.end),
        tags: normalizeTags(v.tags),
      },
      actor,
    );
    return { message: `Added ${formatDuration(durationMs(entry))} to ${projectLabel(project)}` };
  });
}

/**
 * Saves only what changed. The form works in whole minutes, so a time that still shows the same minute keeps
 * its seconds (opening and saving an entry must not move it).
 */
export async function editEntryAction(input: EditEntryInput): Promise<ActionResult<Done>> {
  return runAction(editEntryInput, input, (v, actor, zone) => {
    const entry = getEntry(v.id, actor);
    if (!entry) throw new TrackError("That entry doesn't exist.");
    const set: Parameters<typeof updateEntry>[1] = {};

    const project = projectOf(v.project, actor);
    if (project.id !== entry.projectId) set.projectId = project.id;
    if (v.description !== (entry.description ?? "")) set.description = v.description || null;
    const tags = normalizeTags(v.tags);
    if (tags.join(",") !== entry.tags.join(",")) set.tags = tags;
    if (v.start !== toZonedInput(zone, entry.startedAt)) set.startedAt = typed(zone, v.start).toISOString();
    if (entry.endedAt) {
      if (!v.end) throw new TrackError("Enter an end time.");
      if (v.end !== toZonedInput(zone, entry.endedAt)) set.endedAt = typed(zone, v.end).toISOString();
    }

    if (Object.keys(set).length === 0) return { message: "Nothing changed" };
    updateEntry(entry.id, set, actor);
    return { message: `Updated ${projectLabel(entry.project)}` };
  });
}

export async function deleteEntryAction(input: EntryIdInput): Promise<ActionResult<Done>> {
  return runAction(entryIdInput, input, (v, actor) => {
    const entry = getEntry(v.id, actor);
    if (!entry) throw new TrackError("That entry doesn't exist.");
    deleteEntry(entry.id, actor);
    return { message: `Deleted ${projectLabel(entry.project)} (${formatDuration(durationMs(entry))})` };
  });
}

/** Undo for `deleteEntryAction`. */
export async function restoreEntryAction(input: EntryIdInput): Promise<ActionResult<Done>> {
  return runAction(entryIdInput, input, (v, actor) => {
    const entry = restoreEntry(v.id, actor);
    return { message: `Restored ${formatDuration(durationMs(entry))}` };
  });
}
