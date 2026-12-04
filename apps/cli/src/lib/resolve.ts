import { log, select } from "@clack/prompts";
import type { Detected } from "@track/core";
import {
  findProjectByName,
  linkPath,
  type ProjectWithClient,
  projectLabel,
  projectsForPath,
  projectsForSlug,
} from "@track/core";
import { projectHint } from "./pickers";
import { setupProject } from "./questionnaire";
import { fail, guard, orFail } from "./ui";

const NEW = "__new__";

export type ResolveFlags = { project?: string; client?: string; tag?: string[]; yes?: boolean; new?: boolean };

/**
 * The project for the current directory. A repo can hold several projects:
 * -p picks one by name, otherwise the linked ones are offered (last used preselected),
 * and an unknown directory goes through the setup questionnaire.
 */
export async function resolveProject(found: Detected, flags: ResolveFlags = {}): Promise<ProjectWithClient> {
  if (flags.project) {
    const project = orFail(() => findProjectByName(flags.project as string));
    if (!project) fail(`Unknown project '${flags.project}'. Add it with: track project add`);
    return project;
  }

  const interactive = !flags.yes && !!process.stdin.isTTY;
  let candidates = projectsForPath(found.root);
  let viaOrigin = false;
  if (!candidates.length && found.slug) {
    candidates = projectsForSlug(found.slug);
    viaOrigin = candidates.length > 0;
  }

  if (flags.new || !candidates.length) return setupProject(found, flags);

  let picked = candidates[0]!;
  if (candidates.length > 1) {
    if (interactive) {
      const id = guard(
        await select({
          message: "Which project in this repo?",
          initialValue: candidates[0]!.id,
          options: [
            ...candidates.map((p) => ({ value: p.id, label: projectLabel(p), hint: projectHint(p) })),
            { value: NEW, label: "Add another project…" },
          ],
        }),
      );
      if (id === NEW) return setupProject(found, flags);
      picked = candidates.find((p) => p.id === id)!;
    } else log.info(`Several projects here, using the last used one: ${projectLabel(picked)}.`);
  }

  if (viaOrigin) {
    linkPath(picked.id, found.root);
    log.info(`Recognised '${projectLabel(picked)}' by its git origin.`);
  }
  return picked;
}
