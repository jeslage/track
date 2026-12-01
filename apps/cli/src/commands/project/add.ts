import { intro, outro } from "@clack/prompts";
import { detect, findProjectByName, parseHours, parseRate, projectLabel, updateProject } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { setupProject } from "../../lib/questionnaire";
import { fail, orFail } from "../../lib/ui";

export default defineCommand({
  meta: { name: "add", description: "Add a project and link it to the current repo (use --no-link to skip)" },
  args: {
    name: { type: "positional", required: false, description: "Project name" },
    client: { type: "string", alias: "c", description: "Client name (created if new)" },
    tag: { type: "string", alias: "t", description: "Default tags (comma separated)" },
    planned: { type: "string", description: "Planned time: hours (40, 7.5, 7:30) or working days (5d, 2d 4h)" },
    rate: {
      type: "string",
      description: "Hourly rate overriding the client's, e.g. 120 (needs a client with a currency)",
    },
    "non-billable": { type: "boolean", description: "Time on this project isn't billed" },
    link: { type: "boolean", default: true, description: "Link the current repo (--no-link for none)" },
    yes: { type: "boolean", alias: "y", description: "No questions" },
  },
  async run({ args }) {
    intro(pc.inverse(" track project add "));
    if (args.name && findProjectByName(args.name)) fail(`Project '${args.name}' already exists.`);
    const planned = args.planned ? parseHours(args.planned) : undefined;
    if (args.planned && planned === undefined)
      fail(`Can't read planned hours '${args.planned}'. Try 40, 7:30, 5d or 2d 4h.`);
    const rateCents = args.rate ? parseRate(args.rate) : undefined;
    if (args.rate && rateCents === undefined) fail(`Can't read the rate '${args.rate}'. Try 120 or 85.50.`);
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
    const extra: Parameters<typeof updateProject>[1] = {};
    if (planned !== undefined) extra.plannedMinutes = planned;
    if (rateCents !== undefined) extra.rateCents = rateCents;
    if (args["non-billable"]) extra.billable = false;
    if (Object.keys(extra).length) orFail(() => updateProject(project.id, extra));
    outro(`Added ${projectLabel(project)}${project.client ? ` · ${project.client.name}` : ""}`);
  },
});
