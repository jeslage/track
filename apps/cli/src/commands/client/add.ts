import { intro, outro, text } from "@clack/prompts";
import {
  addClient,
  CLIENT_COLORS,
  findClient,
  suggestClientCode,
  suggestClientColor,
  validateClientCode,
  validateClientColor,
} from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { clientDot, paintClient, pickColor } from "../../lib/color";
import { fail, guard, orFail } from "../../lib/ui";

export default defineCommand({
  meta: { name: "add", description: "Add a client" },
  args: {
    name: { type: "positional", required: false, description: "Client name" },
    code: { type: "string", description: "Short code used in project keys, e.g. MA (suggested from the name)" },
    color: {
      type: "string",
      description: `Color: ${CLIENT_COLORS.map((c) => c.name).join(", ")} (next free one by default)`,
    },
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
    let color = args.color;
    if (color) {
      const error = validateClientColor(color);
      if (error) fail(error);
    } else if (process.stdin.isTTY) color = await pickColor(suggestClientColor());
    const client = orFail(() => addClient(name, code || suggestion, color));
    outro(
      `Added ${clientDot(client.color)} ${paintClient(client.name, client.color)} (${client.code}), projects will be ${client.code}-1, ${client.code}-2, …`,
    );
  },
});
