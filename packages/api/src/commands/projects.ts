import {
  createProject as coreCreateProject,
  updateProject as coreUpdateProject,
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
} from "@track/core";
import { cleanProperties } from "@track/core/pure";
import type { ArchiveProjectInput, DeleteProjectInput, ProjectForm, UpdateProjectInput } from "@track/shared/schemas";
import type { Ctx } from "../context";

/** The saved project: its key (which changes with its client) and name. */
export type SavedProject = { key: string; name: string };

/** Form hours → minutes; empty means no budget. (The form schema already checked the shape.) */
function plannedOf(hours: string): number | null {
  if (!hours) return null;
  const minutes = parseHours(hours);
  if (minutes === undefined)
    throw new TrackError("Enter hours or days, e.g. 40, 7:30, 5d or 2d 4h.", { code: "project.hoursHelp" });
  return minutes;
}

/** Form rate → cents; empty means the client's. */
const rateOf = (rate: string) => (rate ? (parseRate(rate) ?? null) : null);

const gone = () => new TrackError("That project doesn't exist.", { code: "project.notFound" });

function keyOf(id: string): string {
  const project = getProject(id);
  if (!project) throw gone();
  return projectKey(project);
}

export function createProject(input: ProjectForm, ctx: Ctx): SavedProject {
  const project = coreCreateProject(
    {
      name: input.name,
      clientId: input.client || undefined,
      plannedMinutes: plannedOf(input.planned),
      rateCents: rateOf(input.rate),
      billable: input.billable,
      properties: cleanProperties(input.properties),
      notes: input.notes,
    },
    ctx.actor,
  );
  return { key: keyOf(project.id), name: project.name };
}

export function updateProject(input: UpdateProjectInput, ctx: Ctx): SavedProject {
  const project = coreUpdateProject(
    input.id,
    {
      name: input.name,
      clientId: input.client || null,
      plannedMinutes: plannedOf(input.planned),
      rateCents: rateOf(input.rate),
      billable: input.billable,
      properties: cleanProperties(input.properties),
      notes: input.notes,
    },
    ctx.actor,
  );
  return { key: keyOf(project.id), name: project.name };
}

export function archiveProject(input: ArchiveProjectInput, ctx: Ctx): { name: string; archived: boolean } {
  const project = coreUpdateProject(
    input.id,
    { archived: input.archived ? new Date().toISOString() : null },
    ctx.actor,
  );
  return { name: project.name, archived: input.archived };
}

export type DeletedProject = {
  name: string;
  /** How many entries the project had. */
  entries: number;
  /** Key of the project the entries moved to, if they did. */
  mergedInto?: string;
};

/**
 * Deletes a project. With `mergeInto` its entries and directory links move to that project first (nothing is lost).
 * Without it a project that has entries is deleted together with them, which needs the typed phrase. The phrase is
 * checked here, against the real entry count, not trusted from the form.
 */
export function deleteProject(input: DeleteProjectInput, ctx: Ctx): DeletedProject {
  const project = getProject(input.id, ctx.actor);
  if (!project) throw gone();
  const entries = entryCount(input.id);

  if (input.mergeInto) {
    mergeProjects(input.id, input.mergeInto, ctx.actor); // moves entries and links, then removes the old project
    return { name: project.name, entries, mergedInto: keyOf(input.mergeInto) }; // after, so a refused merge says nothing about the target
  }
  if (entries > 0 && !isDeleteProjectPhrase(input.confirm))
    throw new TrackError(`Type "${DELETE_PROJECT_PHRASE}" to confirm.`, {
      code: "project.typePhrase",
      params: { phrase: DELETE_PROJECT_PHRASE },
    });
  removeProject(input.id, { withEntries: entries > 0 }, ctx.actor);
  return { name: project.name, entries };
}
