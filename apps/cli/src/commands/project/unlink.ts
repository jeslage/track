import { intro, outro } from "@clack/prompts";
import { detect, projectsForPath, toTilde, unlinkPath } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { pickProject } from "../../lib/pickers";
import { fail } from "../../lib/ui";

export default defineCommand({
  meta: { name: "unlink", description: "Unlink the current repo from a project" },
  args: { name: { type: "positional", required: false, description: "Project (picker if omitted)" } },
  async run({ args }) {
    intro(pc.inverse(" track project unlink "));
    const { root } = await detect();
    if (!projectsForPath(root).length) fail(`${toTilde(root)} isn't linked to any project.`);
    const project = await pickProject(args.name, "Unlink which project?");
    unlinkPath(project.id, root);
    outro(`${toTilde(root)} no longer tracks ${project.name}`);
  },
});
