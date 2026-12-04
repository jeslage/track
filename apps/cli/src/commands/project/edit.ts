import { confirm, intro, outro, select, text } from "@clack/prompts";
import { addClient, formatHours, listClients, parseHours, parseRate, updateProject } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { pickProject } from "../../lib/pickers";
import { changeProperties, flagValues, PROP_HELP, propsFromFlags, UNPROP_HELP } from "../../lib/properties";
import { fail, guard, orFail } from "../../lib/ui";

const NONE = "__none__";
const NEW = "__new__";

export default defineCommand({
  meta: { name: "edit", description: "Rename a project, change its client, archive it" },
  args: {
    name: { type: "positional", required: false, description: "Project (picker if omitted)" },
    rename: { type: "string", description: "New name" },
    client: { type: "string", alias: "c", description: "Client name (created if new); '' for none" },
    planned: {
      type: "string",
      description: "Planned time: hours (40, 7.5, 7:30) or working days (5d, 2d 4h); '' clears the budget",
    },
    rate: {
      type: "string",
      description: "Hourly rate overriding the client's (85, 85.50); '' uses the client's rate",
    },
    billable: { type: "boolean", description: "Bill time on this project" },
    "non-billable": { type: "boolean", description: "Don't bill time on this project" },
    prop: { type: "string", description: PROP_HELP },
    unprop: { type: "string", description: UNPROP_HELP },
    notes: {
      type: "string",
      description: "Notes ('' clears them), Markdown works (**bold**, _italic_, - lists, [links](https://…))",
    },
    archive: { type: "boolean", description: "Archive (hide from pickers)" },
    unarchive: { type: "boolean", description: "Bring back an archived project" },
  },
  async run({ args, rawArgs }) {
    intro(pc.inverse(" track project edit "));
    const project = await pickProject(args.name);
    const flagged =
      [args.rename, args.client, args.planned, args.rate, args.prop, args.unprop, args.notes].some(
        (v) => v !== undefined,
      ) ||
      args.archive ||
      args.unarchive ||
      args.billable ||
      args["non-billable"];
    const set: Parameters<typeof updateProject>[1] = {};

    if (flagged) {
      if (args.rename) set.name = args.rename;
      if (args.client !== undefined)
        set.clientId = args.client ? orFail(() => addClient(args.client as string)).id : null;
      if (args.planned !== undefined) {
        const minutes = args.planned ? parseHours(args.planned) : null;
        if (minutes === undefined) fail(`Can't read planned hours '${args.planned}'. Try 40, 7:30, 5d or 2d 4h.`);
        set.plannedMinutes = minutes;
      }
      const setProps = propsFromFlags(flagValues(rawArgs, "prop"));
      const unsetProps = flagValues(rawArgs, "unprop");
      if (setProps.length || unsetProps.length)
        set.properties = changeProperties(project.properties, setProps, unsetProps);
      if (args.rate !== undefined) {
        const cents = args.rate ? parseRate(args.rate) : null;
        if (cents === undefined) fail(`Can't read the rate '${args.rate}'. Try 120 or 85.50.`);
        set.rateCents = cents;
      }
      if (args.billable && args["non-billable"]) fail("Choose --billable or --non-billable, not both.");
      if (args.billable) set.billable = true;
      if (args["non-billable"]) set.billable = false;
      if (args.notes !== undefined) set.notes = args.notes;
      if (args.archive) set.archived = new Date().toISOString();
      if (args.unarchive) set.archived = null;
    } else {
      const name = guard(
        await text({ message: "Name", initialValue: project.name, validate: (v) => (v ? undefined : "Required.") }),
      );
      if (name !== project.name) set.name = name;

      const clients = listClients();
      const picked = guard(
        await select({
          message: "Client",
          initialValue: project.clientId ?? NONE,
          options: [
            ...clients.map((c) => ({ value: c.id, label: c.name })),
            { value: NEW, label: "Add new client…" },
            { value: NONE, label: "No client" },
          ],
        }),
      );
      const clientId =
        picked === NEW
          ? addClient(guard(await text({ message: "Client name", validate: (v) => (v ? undefined : "Required.") }))).id
          : picked === NONE
            ? null
            : picked;
      if (clientId !== project.clientId) set.clientId = clientId;

      const planned = guard(
        await text({
          message: "Planned time, hours or days (empty for none)",
          initialValue: project.plannedMinutes
            ? project.plannedMinutes
              ? formatHours(project.plannedMinutes)
              : ""
            : "",
          validate: (v) => (!v || parseHours(v) !== undefined ? undefined : "Try 40, 7:30, 5d or 2d 4h."),
        }),
      );
      const plannedMinutes = planned ? (parseHours(planned) ?? null) : null;
      if (plannedMinutes !== project.plannedMinutes) set.plannedMinutes = plannedMinutes;
      if (!project.archived && guard(await confirm({ message: "Archive this project?", initialValue: false })))
        set.archived = new Date().toISOString();
    }

    if (!Object.keys(set).length) return outro("Nothing changed.");
    orFail(() => updateProject(project.id, set));
    outro(`Updated ${set.name ?? project.name}`);
  },
});
