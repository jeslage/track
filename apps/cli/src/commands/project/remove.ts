import { autocomplete, confirm, intro, log, outro, text } from "@clack/prompts";
import {
  DELETE_PROJECT_PHRASE,
  entryCount,
  formatDuration,
  isDeleteProjectPhrase,
  listProjects,
  mergeProjects,
  type ProjectWithClient,
  projectLabel,
  projectTotalMs,
  removeProject,
} from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { pickProject, projectHint } from "../../lib/pickers";
import { fail, guard, orFail } from "../../lib/ui";

const NOWHERE = "__nowhere__";

export default defineCommand({
  meta: {
    name: "remove",
    description:
      "Delete a project. With entries you choose where they go (another project, or nowhere = delete them too)",
  },
  args: {
    name: { type: "positional", required: false, description: "Project (picker if omitted)" },
    "merge-into": {
      type: "string",
      description: "Move the project's entries (and directory links) to this project, then delete it",
    },
    yes: { type: "boolean", alias: "y", description: "Skip the confirmation (not the typed one, see --confirm)" },
    confirm: {
      type: "string",
      description: `Delete the entries along with the project: --confirm "${DELETE_PROJECT_PHRASE}" (--yes doesn't count)`,
    },
  },
  async run({ args }) {
    intro(pc.inverse(" track project remove "));
    const project = await pickProject(args.name);
    const n = entryCount(project.id);
    const entries = `${n} ${n === 1 ? "entry" : "entries"}`;

    if (n === 0) {
      if (!args.yes && !guard(await confirm({ message: `Remove ${project.name}?` }))) fail("Cancelled.");
      orFail(() => removeProject(project.id));
      return outro(`Removed ${project.name}`);
    }

    log.warn(
      `${pc.bold(projectLabel(project))} has ${entries} (${formatDuration(projectTotalMs(project.id))} tracked). ` +
        "They are moved or deleted with the project.",
    );

    // Where should the entries go? A project to move them to, or nowhere (they are deleted too).
    let target: ProjectWithClient | undefined;
    const mergeInto = args["merge-into"];
    if (mergeInto) target = await pickProject(mergeInto);
    else if (args.confirm === undefined) {
      if (!process.stdin.isTTY)
        fail(
          `Not deleted. Pass --merge-into <project> to keep the entries, or --confirm "${DELETE_PROJECT_PHRASE}" to delete them too.`,
        );
      const others = listProjects(true).filter((p) => p.id !== project.id);
      const choice = guard(
        await autocomplete({
          message: `Move the ${entries} to another project?`,
          placeholder: "Type to filter",
          options: [
            { value: NOWHERE, label: `No, delete the ${entries} with the project` },
            ...others.map((p) => ({ value: p.id, label: projectLabel(p), hint: projectHint(p) })),
          ],
        }),
      );
      target = others.find((p) => p.id === choice);
    }

    if (target) {
      if (target.id === project.id) fail("Pick a different project to move the entries to.");
      const message = `Move ${entries} to ${projectLabel(target)} and delete ${project.name}?`;
      if (!args.yes && !guard(await confirm({ message }))) fail("Cancelled.");
      orFail(() => mergeProjects(project.id, target.id));
      return outro(`Moved ${entries} to ${projectLabel(target)} and deleted ${project.name}`);
    }

    // The entries are deleted too: always a typed phrase, `--yes` doesn't replace it.
    let typed = args.confirm;
    if (typed === undefined)
      typed = guard(
        await text({
          message: `Type "${DELETE_PROJECT_PHRASE}" to delete ${project.name} and its ${entries}`,
          validate: (v) => (isDeleteProjectPhrase(v) ? undefined : `Type exactly: ${DELETE_PROJECT_PHRASE}`),
        }),
      );
    if (!isDeleteProjectPhrase(typed)) fail(`Not deleted. Confirm by typing "${DELETE_PROJECT_PHRASE}".`);
    orFail(() => removeProject(project.id, { withEntries: true }));
    outro(`Deleted ${project.name} and its ${entries}`);
  },
});
