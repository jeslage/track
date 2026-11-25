import { intro, outro } from "@clack/prompts";
import { defineCommand } from "citty";
import pc from "picocolors";
import { runJson, startJson } from "../lib/json";
import { startTracking } from "../lib/tracking";

export const startArgs = {
  description: { type: "positional", required: false, description: "What you're working on" },
  project: { type: "string", alias: "p", description: "Project name (overrides detection)" },
  client: { type: "string", alias: "c", description: "Client for a new project" },
  tag: { type: "string", alias: "t", description: "Tag (comma separated)" },
  at: { type: "string", description: 'Start time, e.g. 09:30 or "15m ago"' },
  new: { type: "boolean", description: "Set up another project for this repo" },
  yes: { type: "boolean", alias: "y", description: "Accept detected defaults, no questions" },
  json: { type: "boolean", description: "Machine-readable result, no prompts (needs -p)" },
} as const;

export default defineCommand({
  meta: { name: "start", description: "Start tracking time for the project in the current directory" },
  args: startArgs,
  async run({ args }) {
    if (args.json) return runJson(() => startJson(args, false));
    intro(pc.inverse(" track start "));
    await startTracking(args, false);
    outro("Run `track stop` when you're done.");
  },
});
