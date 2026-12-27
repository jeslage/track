"use server";

import * as projects from "@track/api/commands/projects";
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

// The rules live in @track/api (data only); these wrap them with the session and word the result.

type Saved = { message: string /** The project's key, which changes with its client. */; key: string };

export async function createProjectAction(input: ProjectForm): Promise<ActionResult<Saved>> {
  return runAction(projectForm, input, (v, actor, zone, t) => {
    const { key, name } = projects.createProject(v, { actor, zone });
    return { message: t("projects.added", { key, name }), key };
  });
}

export async function updateProjectAction(input: UpdateProjectInput): Promise<ActionResult<Saved>> {
  return runAction(updateProjectInput, input, (v, actor, zone, t) => {
    const { key, name } = projects.updateProject(v, { actor, zone });
    return { message: t("projects.updated", { key, name }), key };
  });
}

export async function archiveProjectAction(input: ArchiveProjectInput): Promise<ActionResult<{ message: string }>> {
  return runAction(archiveProjectInput, input, (v, actor, zone, t) => {
    const { name, archived } = projects.archiveProject(v, { actor, zone });
    return { message: t(archived ? "projects.archived" : "projects.restored", { name }) };
  });
}

type Deleted = { message: string /** Key of the project the entries moved to, if they did. */; mergedInto?: string };

/** See `deleteProject` in @track/api: merge first, or delete with its entries after the typed phrase. */
export async function deleteProjectAction(input: DeleteProjectInput): Promise<ActionResult<Deleted>> {
  return runAction(deleteProjectInput, input, (v, actor, zone, t) => {
    const r = projects.deleteProject(v, { actor, zone });
    const entries = t("projects.entries", { count: r.entries });
    if (r.mergedInto)
      return { message: t("projects.moved", { entries, key: r.mergedInto, name: r.name }), mergedInto: r.mergedInto };
    return {
      message: r.entries ? t("projects.deleted", { name: r.name, entries }) : t("projects.removed", { name: r.name }),
    };
  });
}
