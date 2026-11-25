import { intro, outro } from "@clack/prompts";
import { durationMs, finishEntry, formatDuration, parseAt, projectLabel, runningEntry } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { runJson, stopJson } from "../lib/json";
import { chooseStopTime } from "../lib/tracking";
import { fail } from "../lib/ui";

export default defineCommand({
  meta: { name: "stop", description: "Stop the running timer" },
  args: {
    at: { type: "string", description: 'Stop time, e.g. 17:45 or "10m ago"' },
    yes: { type: "boolean", alias: "y", description: "Stop now, no questions" },
    json: { type: "boolean", description: "Machine-readable result, no prompts" },
  },
  async run({ args }) {
    if (args.json) return runJson(() => stopJson(args));
    intro(pc.inverse(" track stop "));
    const running = runningEntry();
    if (!running) fail("Nothing is being tracked. Start with: track start");
    const endedAt = args.at
      ? (parseAt(args.at) ?? fail(`Can't read time '${args.at}'.`))
      : await chooseStopTime(running, new Date(), args.yes);
    if (endedAt < new Date(running.startedAt)) fail("Stop time is before the start time.");
    const { entry, discarded } = finishEntry(running.id, endedAt);
    if (discarded) {
      outro(
        `Discarded ${pc.bold(projectLabel(running.project))}: only ${formatDuration(durationMs(entry))}, too short to keep`,
      );
      return;
    }
    outro(`Stopped ${pc.bold(projectLabel(running.project))} after ${pc.bold(formatDuration(durationMs(entry)))}`);
  },
});
