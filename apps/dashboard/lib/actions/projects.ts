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
import type { Translate } from "@/lib/messages";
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
const plannedOf = (hours: string, t: Translate) => {
  if (!hours) return null;
  const minutes = parseHours(hours);
  if (minutes === undefined) throw new TrackError(t("projects.hoursHelp"));
  return minutes;
};

/** Form rate → cents; empty means the client's. */
const rateOf = (rate: string) => (rate ? (parseRate(rate) ?? null) : null);

const keyOf = (id: string, t: Translate) => {
  const project = getProject(id);
  if (!project) throw new TrackError(t("projects.gone"));
  return projectKey(project);
};

export async function createProjectAction(input: ProjectForm): Promise<ActionResult<Saved>> {
  return runAction(projectForm, input, (v, actor, _zone, t) => {
    const project = createProject(
      {
        name: v.name,
        clientId: v.client || undefined,
        plannedMinutes: plannedOf(v.planned, t),
        rateCents: rateOf(v.rate),
        billable: v.billable,
        properties: cleanProperties(v.properties),
        notes: v.notes,
      },
      actor,
    );
    const key = keyOf(project.id, t);
    return { message: t("projects.added", { key, name: project.name }), key };
  });
}

export async function updateProjectAction(input: UpdateProjectInput): Promise<ActionResult<Saved>> {
  return runAction(updateProjectInput, input, (v, actor, _zone, t) => {
    const project = updateProject(
      v.id,
      {
        name: v.name,
        clientId: v.client || null,
        plannedMinutes: plannedOf(v.planned, t),
        rateCents: rateOf(v.rate),
        billable: v.billable,
        properties: cleanProperties(v.properties),
        notes: v.notes,
      },
      actor,
    );
    const key = keyOf(project.id, t);
    return { message: t("projects.updated", { key, name: project.name }), key };
  });
}

export async function archiveProjectAction(input: ArchiveProjectInput): Promise<ActionResult<{ message: string }>> {
  return runAction(archiveProjectInput, input, (v, actor, _zone, t) => {
    const project = updateProject(v.id, { archived: v.archived ? new Date().toISOString() : null }, actor);
    return { message: t(v.archived ? "projects.archived" : "projects.restored", { name: project.name }) };
  });
}

type Deleted = { message: string /** Key of the project the entries moved to, if they did. */; mergedInto?: string };

/**
 * Deletes a project. With `mergeInto` its entries and directory links move to that project first (nothing is lost).
 * Without it a project that has entries is deleted together with them, which needs the typed phrase. The phrase is
 * checked here, against the real entry count, not trusted from the form.
 */
export async function deleteProjectAction(input: DeleteProjectInput): Promise<ActionResult<Deleted>> {
  return runAction(deleteProjectInput, input, (v, actor, _zone, t) => {
    const project = getProject(v.id, actor);
    if (!project) throw new TrackError(t("projects.gone"));
    const n = entryCount(v.id);
    const entries = t("projects.entries", { count: n });

    if (v.mergeInto) {
      mergeProjects(v.id, v.mergeInto, actor); // moves entries and links, then removes the old project
      const key = keyOf(v.mergeInto, t); // after, so a refused merge says nothing about the target
      return { message: t("projects.moved", { entries, key, name: project.name }), mergedInto: key };
    }
    if (n > 0 && !isDeleteProjectPhrase(v.confirm))
      throw new TrackError(t("projects.typePhrase", { phrase: DELETE_PROJECT_PHRASE }));
    removeProject(v.id, { withEntries: n > 0 }, actor);
    return {
      message: n
        ? t("projects.deleted", { name: project.name, entries })
        : t("projects.removed", { name: project.name }),
    };
  });
}
