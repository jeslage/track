import { intro, outro, text } from "@clack/prompts";
import { addClient, findClient, suggestClientCode, validateClientCode } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { fail, guard } from "../../lib/ui";

export default defineCommand({
  meta: { name: "add", description: "Add a client" },
  args: {
    name: { type: "positional", required: false, description: "Client name" },
    code: { type: "string", description: "Short code used in project keys, e.g. MA (suggested from the name)" },
  },
  async run({ args }) {
    intro(pc.inverse(" track client add "));
    const name =
      args.name ?? guard(await text({ message: "Client name", validate: (v) => (v ? undefined : "Required.") }));
    if (findClient(name)) fail(`Client '${name}' already exists.`);
    const suggestion = suggestClientCode(name);
    let code = args.code;
    if (code) {
      const error = validateClientCode(code);
      if (error) fail(error);
    } else if (process.stdin.isTTY) {
      code = guard(
        await text({
          message: "Short code (project keys look like MA-1)",
          initialValue: suggestion,
          validate: (v) => validateClientCode(v ?? ""),
        }),
      );
    }
    const client = addClient(name, code || suggestion);
    outro(`Added ${client.name} (${client.code}), projects will be ${client.code}-1, ${client.code}-2, …`);
  },
});
