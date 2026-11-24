import { intro, outro } from "@clack/prompts";
import { detect, linkPath, toTilde } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { pickProject } from "../../lib/pickers";

export default defineCommand({
  meta: { name: "link", description: "Link the current repo to a project (a repo can have several)" },
  args: { name: { type: "positional", required: false, description: "Project (picker if omitted)" } },
  async run({ args }) {
    intro(pc.inverse(" track project link "));
    const project = await pickProject(args.name, "Link which project to this repo?");
    const { root } = await detect();
    linkPath(project.id, root);
    outro(`${toTilde(root)} → ${project.name}`);
  },
});
