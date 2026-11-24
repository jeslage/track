import { confirm, intro, log, outro, text } from "@clack/prompts";
import {
  DELETE_PROJECT_PHRASE,
  entryCount,
  formatDuration,
  isDeleteProjectPhrase,
  projectLabel,
  projectTotalMs,
  removeProject,
} from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { pickProject } from "../../lib/pickers";
import { fail, guard, orFail } from "../../lib/ui";

export default defineCommand({
  meta: {
    name: "remove",
    description: "Remove a project; one with entries asks you to type 'delete project' and deletes them too",
  },
  args: {
    name: { type: "positional", required: false, description: "Project (picker if omitted)" },
    yes: { type: "boolean", alias: "y", description: "Skip the confirmation for a project without entries" },
    confirm: {
      type: "string",
      description: `Confirm deleting a project WITH its entries: --confirm "${DELETE_PROJECT_PHRASE}" (--yes doesn't count)`,
    },
  },
  async run({ args }) {
    intro(pc.inverse(" track project remove "));
    const project = await pickProject(args.name);
    const n = entryCount(project.id);

    if (n === 0) {
      if (!args.yes && !guard(await confirm({ message: `Remove ${project.name}?` }))) fail("Cancelled.");
      orFail(() => removeProject(project.id));
      return outro(`Removed ${project.name}`);
    }

    // Deleting entries is destructive, so a typed phrase is always needed, `--yes` doesn't replace it.
    const tracked = formatDuration(projectTotalMs(project.id));
    log.warn(
      `${pc.bold(projectLabel(project))} has ${n} ${n === 1 ? "entry" : "entries"} (${tracked} tracked). ` +
        "Deleting the project deletes them too.\n" +
        "To keep the time: archive it (track project edit --archive) or merge it (track project merge).",
    );
    let typed = args.confirm;
    if (typed === undefined) {
      if (!process.stdin.isTTY)
        fail(`Not deleted. To delete it with its entries, pass --confirm "${DELETE_PROJECT_PHRASE}".`);
      typed = guard(
        await text({
          message: `Type "${DELETE_PROJECT_PHRASE}" to delete ${project.name} and its ${n} ${n === 1 ? "entry" : "entries"}`,
          validate: (v) => (isDeleteProjectPhrase(v) ? undefined : `Type exactly: ${DELETE_PROJECT_PHRASE}`),
        }),
      );
    }
    if (!isDeleteProjectPhrase(typed)) fail(`Not deleted. Confirm by typing "${DELETE_PROJECT_PHRASE}".`);
    orFail(() => removeProject(project.id, { withEntries: true }));
    outro(`Deleted ${project.name} and its ${n} ${n === 1 ? "entry" : "entries"}`);
  },
});
