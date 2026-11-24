import { intro, outro, text } from "@clack/prompts";
import { addClient, findClient } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { fail, guard } from "../../lib/ui";

export default defineCommand({
  meta: { name: "add", description: "Add a client" },
  args: {
    name: { type: "positional", required: false, description: "Client name" },
    code: { type: "string", description: "Short code, e.g. ACME" },
  },
  async run({ args }) {
    intro(pc.inverse(" track client add "));
    const name =
      args.name ?? guard(await text({ message: "Client name", validate: (v) => (v ? undefined : "Required.") }));
    if (findClient(name)) fail(`Client '${name}' already exists.`);
    const code =
      args.code ?? (args.name ? "" : guard(await text({ message: "Short code (optional)", placeholder: "ACME" })));
    const client = addClient(name, code);
    outro(`Added ${client.name}${client.code ? ` (${client.code})` : ""}`);
  },
});
