import { confirm, intro, outro } from "@clack/prompts";
import { entryCount, removeProject } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { pickProject } from "../../lib/pickers";
import { fail, guard, orFail } from "../../lib/ui";

export default defineCommand({
  meta: { name: "remove", description: "Remove a project without entries (otherwise archive or merge it)" },
  args: {
    name: { type: "positional", required: false, description: "Project (picker if omitted)" },
    yes: { type: "boolean", alias: "y", description: "Skip confirmation" },
  },
  async run({ args }) {
    intro(pc.inverse(" track project remove "));
    const project = await pickProject(args.name);
    const n = entryCount(project.id);
    if (n)
      fail(
        `${project.name} has ${n} entries. Archive it (track project edit --archive) or merge it into another project.`,
      );
    if (!args.yes && !guard(await confirm({ message: `Remove ${project.name}?` }))) fail("Cancelled.");
    orFail(() => removeProject(project.id));
    outro(`Removed ${project.name}`);
  },
});
