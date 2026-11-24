"use server";

import {
  createProject,
  getProject,
  mergeProjects,
  normalizeTags,
  projectKey,
  removeProject,
  TrackError,
  updateProject,
} from "@track/core";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/lib/actions/run";
import {
  type ArchiveProjectInput,
  archiveProjectInput,
  type EntryIdInput,
  idInput,
  type MergeProjectInput,
  mergeProjectInput,
  type ProjectForm,
  projectForm,
  type UpdateProjectInput,
  updateProjectInput,
} from "@/lib/schemas";

type Saved = { message: string /** The project's key, which changes with its client. */; key: string };

const keyOf = (id: string) => {
  const project = getProject(id);
  if (!project) throw new TrackError("That project doesn't exist.");
  return projectKey(project);
};

export async function createProjectAction(input: ProjectForm): Promise<ActionResult<Saved>> {
  return runAction(projectForm, input, (v) => {
    const project = createProject({ name: v.name, clientId: v.client || undefined, tags: normalizeTags(v.tags) });
    const key = keyOf(project.id);
    return { message: `Added ${key} ${project.name}`, key };
  });
}

export async function updateProjectAction(input: UpdateProjectInput): Promise<ActionResult<Saved>> {
  return runAction(updateProjectInput, input, (v) => {
    const project = updateProject(v.id, { name: v.name, clientId: v.client || null, tags: normalizeTags(v.tags) });
    const key = keyOf(project.id);
    return { message: `Updated ${key} ${project.name}`, key };
  });
}

export async function archiveProjectAction(input: ArchiveProjectInput): Promise<ActionResult<{ message: string }>> {
  return runAction(archiveProjectInput, input, (v) => {
    const project = updateProject(v.id, { archived: v.archived ? new Date().toISOString() : null });
    return { message: `${v.archived ? "Archived" : "Restored"} ${project.name}` };
  });
}

/** Moves the entries and directory links of `from` into `into`, then removes `from`. */
export async function mergeProjectAction(input: MergeProjectInput): Promise<ActionResult<Saved>> {
  return runAction(mergeProjectInput, input, (v) => {
    const from = getProject(v.from);
    const key = keyOf(v.into);
    mergeProjects(v.from, v.into);
    return { message: `Merged ${from?.name ?? "project"} into ${key}`, key };
  });
}

/** Only for a project without entries (otherwise archive or merge it). */
export async function deleteProjectAction(input: EntryIdInput): Promise<ActionResult<{ message: string }>> {
  return runAction(idInput, input, (v) => {
    const project = getProject(v.id);
    removeProject(v.id);
    return { message: `Removed ${project?.name ?? "project"}` };
  });
}
