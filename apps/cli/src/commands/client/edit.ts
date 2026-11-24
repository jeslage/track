import { intro, outro, text } from "@clack/prompts";
import {
  CLIENT_COLORS,
  findClient,
  suggestClientColor,
  updateClient,
  validateClientCode,
  validateClientColor,
} from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { pickColor } from "../../lib/color";
import { pickClient } from "../../lib/pickers";
import { fail, guard, orFail } from "../../lib/ui";

export default defineCommand({
  meta: { name: "edit", description: "Rename a client or change its code, color and notes" },
  args: {
    name: { type: "positional", required: false, description: "Client (picker if omitted)" },
    rename: { type: "string", description: "New name" },
    code: { type: "string", description: "New short code" },
    color: { type: "string", description: `Color: ${CLIENT_COLORS.map((c) => c.name).join(", ")}` },
    notes: { type: "string", description: "Notes" },
  },
  async run({ args }) {
    intro(pc.inverse(" track client edit "));
    const client = await pickClient(args.name);
    const flagged = [args.rename, args.code, args.color, args.notes].some((v) => v !== undefined);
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
    orFail(() => updateClient(client.id, { name, code, color: color?.toLowerCase() ?? null, notes: notes || null }));
    outro(`Updated ${name}${code !== client.code ? ` (project keys are now ${code}-…)` : ""}`);
  },
});
