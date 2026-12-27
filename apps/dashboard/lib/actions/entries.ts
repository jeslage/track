"use server";

import * as entries from "@track/api/commands/entries";
import { formatDuration } from "@track/core";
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

// The rules live in @track/api (data only); these wrap them with the session and word the result.

type Done = { message: string };

export async function addEntryAction(input: AddEntryInput): Promise<ActionResult<Done>> {
  return runAction(addEntryInput, input, (v, actor, zone, t, _tr, tag) => {
    const r = entries.addEntry(v, { actor, zone });
    return { message: t("entries.added", { duration: formatDuration(r.durationMs, tag), project: r.project }) };
  });
}

export async function editEntryAction(input: EditEntryInput): Promise<ActionResult<Done>> {
  return runAction(editEntryInput, input, (v, actor, zone, t) => {
    const r = entries.editEntry(v, { actor, zone });
    return { message: r.changed ? t("entries.updated", { project: r.project }) : t("entries.unchanged") };
  });
}

export async function deleteEntryAction(input: EntryIdInput): Promise<ActionResult<Done>> {
  return runAction(entryIdInput, input, (v, actor, zone, t, _tr, tag) => {
    const r = entries.deleteEntry(v, { actor, zone });
    return { message: t("entries.deleted", { project: r.project, duration: formatDuration(r.durationMs, tag) }) };
  });
}

/** Undo for `deleteEntryAction`. */
export async function restoreEntryAction(input: EntryIdInput): Promise<ActionResult<Done>> {
  return runAction(entryIdInput, input, (v, actor, zone, t, _tr, tag) => {
    const r = entries.restoreEntry(v, { actor, zone });
    return { message: t("entries.restored", { duration: formatDuration(r.durationMs, tag) }) };
  });
}
