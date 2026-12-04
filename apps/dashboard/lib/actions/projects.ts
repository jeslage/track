"use server";

import {
  createProject,
  DELETE_PROJECT_PHRASE,
  entryCount,
  getProject,
  isDeleteProjectPhrase,
  mergeProjects,
  parseHours,
  parseRate,
  projectKey,
  removeProject,
  TrackError,
  updateProject,
} from "@track/core";
import { cleanProperties } from "@track/core/pure";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/lib/actions/run";
import {
  type ArchiveProjectInput,
  archiveProjectInput,
  type DeleteProjectInput,
  deleteProjectInput,
  type ProjectForm,
  projectForm,
  type UpdateProjectInput,
  updateProjectInput,
} from "@/lib/schemas";

type Saved = { message: string /** The project's key, which changes with its client. */; key: string };

/** Form hours → minutes; empty means no budget. (The form schema already checked the shape.) */
const plannedOf = (hours: string) => {
  if (!hours) return null;
  const minutes = parseHours(hours);
  if (minutes === undefined) throw new TrackError("Enter hours or days, e.g. 40, 7:30, 5d or 2d 4h.");
  return minutes;
};

/** Form rate → cents; empty means the client's. */
const rateOf = (rate: string) => (rate ? (parseRate(rate) ?? null) : null);

const keyOf = (id: string) => {
  const project = getProject(id);
  if (!project) throw new TrackError("That project doesn't exist.");
  return projectKey(project);
};

export async function createProjectAction(input: ProjectForm): Promise<ActionResult<Saved>> {
  return runAction(projectForm, input, (v, actor) => {
    const project = createProject(
      {
        name: v.name,
        clientId: v.client || undefined,
        plannedMinutes: plannedOf(v.planned),
        rateCents: rateOf(v.rate),
        billable: v.billable,
        properties: cleanProperties(v.properties),
        notes: v.notes,
      },
      actor,
    );
    const key = keyOf(project.id);
    return { message: `Added ${key} ${project.name}`, key };
  });
}

export async function updateProjectAction(input: UpdateProjectInput): Promise<ActionResult<Saved>> {
  return runAction(updateProjectInput, input, (v, actor) => {
    const project = updateProject(
      v.id,
      {
        name: v.name,
        clientId: v.client || null,
        plannedMinutes: plannedOf(v.planned),
        rateCents: rateOf(v.rate),
        billable: v.billable,
        properties: cleanProperties(v.properties),
        notes: v.notes,
      },
      actor,
    );
    const key = keyOf(project.id);
    return { message: `Updated ${key} ${project.name}`, key };
  });
}

export async function archiveProjectAction(input: ArchiveProjectInput): Promise<ActionResult<{ message: string }>> {
  return runAction(archiveProjectInput, input, (v, actor) => {
    const project = updateProject(v.id, { archived: v.archived ? new Date().toISOString() : null }, actor);
    return { message: `${v.archived ? "Archived" : "Restored"} ${project.name}` };
  });
}

type Deleted = { message: string /** Key of the project the entries moved to, if they did. */; mergedInto?: string };

/**
 * Deletes a project. With `mergeInto` its entries and directory links move to that project first (nothing is lost).
 * Without it a project that has entries is deleted together with them, which needs the typed phrase. The phrase is
 * checked here, against the real entry count, not trusted from the form.
 */
export async function deleteProjectAction(input: DeleteProjectInput): Promise<ActionResult<Deleted>> {
  return runAction(deleteProjectInput, input, (v, actor) => {
    const project = getProject(v.id, actor);
    if (!project) throw new TrackError("That project doesn't exist.");
    const n = entryCount(v.id);
    const entries = `${n} ${n === 1 ? "entry" : "entries"}`;

    if (v.mergeInto) {
      mergeProjects(v.id, v.mergeInto, actor); // moves entries and links, then removes the old project
      const key = keyOf(v.mergeInto); // after, so a refused merge says nothing about the target
      return { message: `Moved ${entries} to ${key} and deleted ${project.name}`, mergedInto: key };
    }
    if (n > 0 && !isDeleteProjectPhrase(v.confirm)) throw new TrackError(`Type "${DELETE_PROJECT_PHRASE}" to confirm.`);
    removeProject(v.id, { withEntries: n > 0 }, actor);
    return { message: n ? `Deleted ${project.name} and its ${entries}` : `Removed ${project.name}` };
  });
}
