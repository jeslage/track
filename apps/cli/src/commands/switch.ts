import { intro, outro } from "@clack/prompts";
import { defineCommand } from "citty";
import pc from "picocolors";
import { runJson, startJson } from "../lib/json";
import { startTracking } from "../lib/tracking";
import { startArgs } from "./start";

export default defineCommand({
  meta: { name: "switch", description: "Stop the running timer and start tracking another project right away" },
  args: startArgs,
  async run({ args }) {
    if (args.json) return runJson(() => startJson(args, true));
    intro(pc.inverse(" track switch "));
    await startTracking(args, true);
    outro("Switched.");
  },
});
