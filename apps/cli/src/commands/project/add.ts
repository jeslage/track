import { intro, outro } from "@clack/prompts";
import { detect, findProjectByName, projectLabel } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { setupProject } from "../../lib/questionnaire";
import { fail } from "../../lib/ui";

export default defineCommand({
  meta: { name: "add", description: "Add a project and link it to the current repo (use --no-link to skip)" },
  args: {
    name: { type: "positional", required: false, description: "Project name" },
    client: { type: "string", alias: "c", description: "Client name (created if new)" },
    tag: { type: "string", alias: "t", description: "Default tags (comma separated)" },
    link: { type: "boolean", default: true, description: "Link the current repo (--no-link for none)" },
    yes: { type: "boolean", alias: "y", description: "No questions" },
  },
  async run({ args }) {
    intro(pc.inverse(" track project add "));
    if (args.name && findProjectByName(args.name)) fail(`Project '${args.name}' already exists.`);
    const found = await detect();
    const project = await setupProject(found, {
      name: args.name,
      client: args.client,
      tag: args.tag
        ?.split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      yes: args.yes,
      noLink: !args.link,
    });
    outro(`Added ${projectLabel(project)}${project.client ? ` · ${project.client.name}` : ""}`);
  },
});
