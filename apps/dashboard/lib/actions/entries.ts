"use server";

import {
  type Actor,
  addEntry,
  deleteEntry,
  durationMs,
  findProjectByName,
  formatDuration,
  getEntry,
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
import type { Translate } from "@/lib/messages";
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

function projectOf(ref: string, actor: Actor, t: Translate) {
  const project = findProjectByName(ref, actor);
  if (!project) throw new TrackError(t("entries.noProject", { ref }));
  return project;
}

export async function addEntryAction(input: AddEntryInput): Promise<ActionResult<Done>> {
  return runAction(addEntryInput, input, (v, actor, zone, t, _tr, tag) => {
    const project = projectOf(v.project, actor, t);
    const entry = addEntry(
      {
        projectId: project.id,
        description: v.description,
        startedAt: typed(zone, v.start),
        endedAt: typed(zone, v.end),
      },
      actor,
    );
    return {
      message: t("entries.added", { duration: formatDuration(durationMs(entry), tag), project: projectLabel(project) }),
    };
  });
}

/**
 * Saves only what changed. The form works in whole minutes, so a time that still shows the same minute keeps
 * its seconds (opening and saving an entry must not move it).
 */
export async function editEntryAction(input: EditEntryInput): Promise<ActionResult<Done>> {
  return runAction(editEntryInput, input, (v, actor, zone, t) => {
    const entry = getEntry(v.id, actor);
    if (!entry) throw new TrackError(t("entries.gone"));
    const set: Parameters<typeof updateEntry>[1] = {};

    const project = projectOf(v.project, actor, t);
    if (project.id !== entry.projectId) set.projectId = project.id;
    if (v.description !== (entry.description ?? "")) set.description = v.description || null;
    if (v.start !== toZonedInput(zone, entry.startedAt)) set.startedAt = typed(zone, v.start).toISOString();
    if (entry.endedAt) {
      if (!v.end) throw new TrackError(t("entries.needEnd"));
      if (v.end !== toZonedInput(zone, entry.endedAt)) set.endedAt = typed(zone, v.end).toISOString();
    }

    if (Object.keys(set).length === 0) return { message: t("entries.unchanged") };
    updateEntry(entry.id, set, actor);
    return { message: t("entries.updated", { project: projectLabel(entry.project) }) };
  });
}

export async function deleteEntryAction(input: EntryIdInput): Promise<ActionResult<Done>> {
  return runAction(entryIdInput, input, (v, actor, _zone, t, _tr, tag) => {
    const entry = getEntry(v.id, actor);
    if (!entry) throw new TrackError(t("entries.gone"));
    deleteEntry(entry.id, actor);
    return {
      message: t("entries.deleted", {
        project: projectLabel(entry.project),
        duration: formatDuration(durationMs(entry), tag),
      }),
    };
  });
}

/** Undo for `deleteEntryAction`. */
export async function restoreEntryAction(input: EntryIdInput): Promise<ActionResult<Done>> {
  return runAction(entryIdInput, input, (v, actor, _zone, t, _tr, tag) => {
    const entry = restoreEntry(v.id, actor);
    return { message: t("entries.restored", { duration: formatDuration(durationMs(entry), tag) }) };
  });
}
