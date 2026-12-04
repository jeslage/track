import { intro, outro } from "@clack/prompts";
import { detect, parseHours, parseRate, projectLabel, updateProject } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { flagValues, PROP_HELP, propsFromFlags } from "../../lib/properties";
import { setupProject } from "../../lib/questionnaire";
import { fail, orFail } from "../../lib/ui";

export default defineCommand({
  meta: { name: "add", description: "Add a project and link it to the current repo (use --no-link to skip)" },
  args: {
    name: { type: "positional", required: false, description: "Project name" },
    client: { type: "string", alias: "c", description: "Client name (created if new)" },
    planned: { type: "string", description: "Planned time: hours (40, 7.5, 7:30) or working days (5d, 2d 4h)" },
    rate: {
      type: "string",
      description: "Hourly rate overriding the client's, e.g. 120 (needs a client with a currency)",
    },
    "non-billable": { type: "boolean", description: "Time on this project isn't billed" },
    prop: { type: "string", description: PROP_HELP },
    notes: { type: "string", description: "Notes, Markdown works (**bold**, _italic_, - lists, [links](https://…))" },
    link: { type: "boolean", default: true, description: "Link the current repo (--no-link for none)" },
    yes: { type: "boolean", alias: "y", description: "No questions" },
  },
  async run({ args, rawArgs }) {
    intro(pc.inverse(" track project add "));
    const planned = args.planned ? parseHours(args.planned) : undefined;
    if (args.planned && planned === undefined)
      fail(`Can't read planned hours '${args.planned}'. Try 40, 7:30, 5d or 2d 4h.`);
    const rateCents = args.rate ? parseRate(args.rate) : undefined;
    if (args.rate && rateCents === undefined) fail(`Can't read the rate '${args.rate}'. Try 120 or 85.50.`);
    const found = await detect();
    const project = await setupProject(found, {
      name: args.name,
      client: args.client,
      yes: args.yes,
      noLink: !args.link,
    });
    const extra: Parameters<typeof updateProject>[1] = {};
    if (planned !== undefined) extra.plannedMinutes = planned;
    if (rateCents !== undefined) extra.rateCents = rateCents;
    if (args["non-billable"]) extra.billable = false;
    if (args.notes !== undefined) extra.notes = args.notes;
    if (args.prop !== undefined) extra.properties = propsFromFlags(flagValues(rawArgs, "prop"));
    if (Object.keys(extra).length) orFail(() => updateProject(project.id, extra));
    outro(`Added ${projectLabel(project)}${project.client ? ` · ${project.client.name}` : ""}`);
  },
});
