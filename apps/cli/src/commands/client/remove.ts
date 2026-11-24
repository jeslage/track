import { confirm, intro, outro } from "@clack/prompts";
import { clientProjectCount, removeClient } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { pickClient } from "../../lib/pickers";
import { fail, guard, orFail } from "../../lib/ui";

export default defineCommand({
  meta: { name: "remove", description: "Remove a client (its projects stay, without a client)" },
  args: {
    name: { type: "positional", required: false, description: "Client (picker if omitted)" },
    yes: { type: "boolean", alias: "y", description: "Skip confirmation" },
  },
  async run({ args }) {
    intro(pc.inverse(" track client remove "));
    const client = await pickClient(args.name);
    const n = clientProjectCount(client.id);
    const message = `Remove ${client.name}?${n ? ` Its ${n} project(s) will have no client.` : ""}`;
    if (!args.yes && !guard(await confirm({ message }))) fail("Cancelled.");
    orFail(() => removeClient(client.id));
    outro(`Removed ${client.name}`);
  },
});
