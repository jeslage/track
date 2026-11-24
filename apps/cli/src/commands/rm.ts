import { confirm, intro, outro } from "@clack/prompts";
import { clock, deleteEntry, durationMs, formatDuration, projectLabel } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { pickEntry, shortId } from "../lib/pickers";
import { fail, guard } from "../lib/ui";

export default defineCommand({
  meta: { name: "rm", description: "Delete an entry (also discards a running timer)" },
  args: {
    id: { type: "positional", required: false, description: "Entry id from `track log` (picker if omitted)" },
    yes: { type: "boolean", alias: "y", description: "Skip confirmation" },
  },
  async run({ args }) {
    intro(pc.inverse(" track rm "));
    const entry = await pickEntry(args.id, "Delete which entry?");
    const label = `${projectLabel(entry.project)} ${clock(entry.startedAt)}–${entry.endedAt ? clock(entry.endedAt) : "now"} (${formatDuration(durationMs(entry))})`;
    if (!args.yes && !guard(await confirm({ message: `Delete ${label}?` }))) fail("Cancelled.");
    deleteEntry(entry.id);
    outro(`Deleted ${shortId(entry.id)}`);
  },
});
