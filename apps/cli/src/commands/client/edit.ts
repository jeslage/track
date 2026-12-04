import { intro, outro, text } from "@clack/prompts";
import {
  CLIENT_COLORS,
  findClient,
  parseRate,
  suggestClientColor,
  updateClient,
  validateClientCode,
  validateClientColor,
} from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { pickColor } from "../../lib/color";
import { pickClient } from "../../lib/pickers";
import { changeProperties, flagValues, PROP_HELP, propsFromFlags, UNPROP_HELP } from "../../lib/properties";
import { fail, guard, orFail } from "../../lib/ui";

export default defineCommand({
  meta: { name: "edit", description: "Rename a client or change its code, color and notes" },
  args: {
    name: { type: "positional", required: false, description: "Client (picker if omitted)" },
    rename: { type: "string", description: "New name" },
    code: { type: "string", description: "New short code" },
    color: { type: "string", description: `Color: ${CLIENT_COLORS.map((c) => c.name).join(", ")}` },
    notes: { type: "string", description: "Notes, Markdown works ('' clears them)" },
    currency: { type: "string", description: "Currency of the client's rates, e.g. EUR; '' clears it" },
    rate: { type: "string", description: "Default hourly rate, e.g. 85 or 85.50 (needs a currency); '' clears it" },
    prop: { type: "string", description: PROP_HELP },
    unprop: { type: "string", description: UNPROP_HELP },
  },
  async run({ args, rawArgs }) {
    intro(pc.inverse(" track client edit "));
    const client = await pickClient(args.name);
    const flagged = [
      args.rename,
      args.code,
      args.color,
      args.notes,
      args.currency,
      args.rate,
      args.prop,
      args.unprop,
    ].some((v) => v !== undefined);
    const ask = async (message: string, value: string | null) =>
      guard(await text({ message, initialValue: value ?? "" }));
    const name = args.rename ?? (flagged ? client.name : await ask("Name", client.name));
    const code = (args.code ?? (flagged ? client.code : await ask("Short code", client.code)) ?? "").toUpperCase();
    const color = args.color ?? (flagged ? client.color : await pickColor(client.color ?? suggestClientColor()));
    const notes = args.notes ?? (flagged ? client.notes : await ask("Notes", client.notes));
    if (!name) fail("Name can't be empty.");
    if (args.color) {
      const colorError = validateClientColor(args.color);
      if (colorError) fail(colorError);
    }
    const clash = findClient(name);
    if (clash && clash.id !== client.id) fail(`Client '${name}' already exists.`);
    const codeError = code === client.code ? undefined : validateClientCode(code, client.id);
    if (codeError) fail(codeError);
    const money: Parameters<typeof updateClient>[1] = {};
    if (args.currency !== undefined) money.currency = args.currency || null;
    if (args.rate !== undefined) {
      const cents = args.rate ? parseRate(args.rate) : null;
      if (cents === undefined) fail(`Can't read the rate '${args.rate}'. Try 85 or 85.50.`);
      money.rateCents = cents;
    }
    const setProps = propsFromFlags(flagValues(rawArgs, "prop"));
    const unsetProps = flagValues(rawArgs, "unprop");
    if (setProps.length || unsetProps.length)
      money.properties = changeProperties(client.properties, setProps, unsetProps);
    orFail(() =>
      updateClient(client.id, { name, code, color: color?.toLowerCase() ?? null, notes: notes || null, ...money }),
    );
    outro(`Updated ${name}${code !== client.code ? ` (project keys are now ${code}-…)` : ""}`);
  },
});
