import { confirm, intro, outro, select, text } from "@clack/prompts";
import { addClient, findProjectByName, listClients, updateProject } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { pickProject } from "../../lib/pickers";
import { fail, guard, orFail } from "../../lib/ui";

const NONE = "__none__";
const NEW = "__new__";

export default defineCommand({
  meta: { name: "edit", description: "Rename a project, change its client or tags, archive it" },
  args: {
    name: { type: "positional", required: false, description: "Project (picker if omitted)" },
    rename: { type: "string", description: "New name" },
    client: { type: "string", alias: "c", description: "Client name (created if new); '' for none" },
    tag: { type: "string", alias: "t", description: "Replace default tags (comma separated)" },
    archive: { type: "boolean", description: "Archive (hide from pickers)" },
    unarchive: { type: "boolean", description: "Bring back an archived project" },
  },
  async run({ args }) {
    intro(pc.inverse(" track project edit "));
    const project = await pickProject(args.name);
    const flagged = [args.rename, args.client, args.tag].some((v) => v !== undefined) || args.archive || args.unarchive;
    const set: Parameters<typeof updateProject>[1] = {};

    if (flagged) {
      if (args.rename) set.name = args.rename;
      if (args.client !== undefined)
        set.clientId = args.client ? orFail(() => addClient(args.client as string)).id : null;
      if (args.tag !== undefined)
        set.tags = args.tag
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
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

      const tags = guard(
        await text({ message: "Default tags (comma separated)", initialValue: project.tags.join(", ") }),
      )
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      if (tags.join(",") !== project.tags.join(",")) set.tags = tags;
      if (!project.archived && guard(await confirm({ message: "Archive this project?", initialValue: false })))
        set.archived = new Date().toISOString();
    }

    if (set.name) {
      const clash = findProjectByName(set.name);
      if (clash && clash.id !== project.id) fail(`Project '${set.name}' already exists.`);
    }
    if (!Object.keys(set).length) return outro("Nothing changed.");
    orFail(() => updateProject(project.id, set));
    outro(`Updated ${set.name ?? project.name}`);
  },
});
