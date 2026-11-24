import {
  clientColorHex,
  clock,
  durationMs,
  entriesBetween,
  formatDuration,
  isForgotten,
  projectKey,
  projectLabel,
  runningEntry,
  startOfDay,
} from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { clientDot, paintClient } from "../lib/color";

export default defineCommand({
  meta: { name: "status", description: "What is being tracked right now, plus today's total" },
  args: {
    short: { type: "boolean", description: "One line for a shell prompt (empty when idle)" },
    json: { type: "boolean", description: "Machine-readable output" },
  },
  run({ args }) {
    const now = new Date();
    const running = runningEntry();
    const today = startOfDay(now);
    const total = entriesBetween(today, new Date(today.getTime() + 36e5 * 25)).reduce(
      (sum, e) => sum + durationMs(e, now),
      0,
    );

    if (args.json) {
      console.log(
        JSON.stringify({
          running: running && {
            key: projectKey(running.project),
            project: running.project.name,
            description: running.description,
            startedAt: running.startedAt,
            elapsedMs: durationMs(running, now),
            forgotten: isForgotten(running, now),
            client: running.project.client && {
              name: running.project.client.name,
              color: clientColorHex(running.project.client.color) ?? null,
            },
          },
          todayMs: total,
        }),
      );
    } else if (args.short) {
      if (running)
        console.log(
          `${projectKey(running.project)} ${running.project.name} ${formatDuration(durationMs(running, now))}${isForgotten(running, now) ? " !" : ""}`,
        );
    } else if (running) {
      const c = running.project.client;
      const client = c ? ` · ${paintClient(c.name, c.color)}` : "";
      console.log(
        `${c?.color ? clientDot(c.color) : pc.green("●")} ${pc.bold(projectLabel(running.project))}${client}${running.description ? ` – ${running.description}` : ""}`,
      );
      console.log(
        `  since ${clock(running.startedAt)} · ${formatDuration(durationMs(running, now))} · today ${formatDuration(total)}`,
      );
      if (isForgotten(running, now))
        console.log(pc.yellow("  Running for a long time. Forgot to stop? Fix it with: track stop --at <time>"));
    } else {
      console.log(`${pc.dim("○")} Not tracking · today ${formatDuration(total)}`);
    }
  },
});
