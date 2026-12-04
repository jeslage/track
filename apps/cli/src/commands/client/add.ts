import { intro, outro, text } from "@clack/prompts";
import {
  CLIENT_COLORS,
  createClient,
  findClient,
  parseRate,
  suggestClientCode,
  suggestClientColor,
  validateClientCode,
  validateClientColor,
} from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { clientDot, paintClient, pickColor } from "../../lib/color";
import { flagValues, PROP_HELP, propsFromFlags } from "../../lib/properties";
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
    currency: { type: "string", description: "Currency of the client's rates, e.g. EUR" },
    rate: { type: "string", description: "Default hourly rate, e.g. 85 or 85.50 (needs --currency)" },
    prop: { type: "string", description: PROP_HELP },
    notes: { type: "string", description: "Notes, Markdown works (**bold**, _italic_, - lists, [links](https://…))" },
  },
  async run({ args, rawArgs }) {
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
    const rateCents = args.rate ? parseRate(args.rate) : undefined;
    if (args.rate && rateCents === undefined) fail(`Can't read the rate '${args.rate}'. Try 85 or 85.50.`);
    const client = orFail(() =>
      createClient({
        name,
        code: code || suggestion,
        color,
        currency: args.currency,
        rateCents,
        properties: propsFromFlags(flagValues(rawArgs, "prop")),
        notes: args.notes,
      }),
    );
    outro(
      `Added ${clientDot(client.color)} ${paintClient(client.name, client.color)} (${client.code}), projects will be ${client.code}-1, ${client.code}-2, …`,
    );
  },
});
