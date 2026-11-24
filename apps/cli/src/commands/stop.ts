import { intro, outro } from "@clack/prompts";
import { durationMs, formatDuration, parseAt, runningEntry, stopEntry } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { fail } from "../lib/ui";

export default defineCommand({
  meta: { name: "stop", description: "Stop the running timer" },
  args: {
    at: { type: "string", description: 'Stop time, e.g. 17:45 or "10m ago"' },
  },
  async run({ args }) {
    intro(pc.inverse(" track stop "));
    const running = runningEntry();
    if (!running) fail("Nothing is being tracked. Start with: track start");
    const endedAt = args.at ? (parseAt(args.at) ?? fail(`Can't read time '${args.at}'.`)) : new Date();
    if (endedAt < new Date(running.startedAt)) fail("Stop time is before the start time.");
    const entry = stopEntry(running.id, endedAt);
    outro(`Stopped ${pc.bold(running.project.name)} after ${pc.bold(formatDuration(durationMs(entry)))}`);
  },
});
