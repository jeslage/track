import {
  clock,
  durationMs,
  formatDuration,
  isForgotten,
  projectKey,
  projectLabel,
  runningEntry,
  statusSnapshot,
} from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { clientDot, paintClient } from "../lib/color";
import { activeProfile } from "../lib/profiles";
import { readLink } from "../lib/server-link";
import { ago } from "../lib/sync";

/** The dashboard this device is logged into (the server's address), null when only local. */
function serverUrl(): string | null {
  try {
    return readLink()?.url ?? null;
  } catch {
    return null;
  }
}

export default defineCommand({
  meta: { name: "status", description: "What is being tracked right now, plus today's total" },
  args: {
    short: { type: "boolean", description: "One line for a shell prompt (empty when idle)" },
    json: { type: "boolean", description: "Machine-readable output" },
  },
  run({ args }) {
    const now = new Date();
    const snapshot = statusSnapshot(now);
    const running = runningEntry();
    const total = snapshot.todayMs;

    if (args.json) {
      console.log(JSON.stringify({ ...snapshot, profile: activeProfile(), server: serverUrl() }));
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
    if (!args.json && !args.short && activeProfile()) console.log(pc.dim(`  profile ${activeProfile()}`));
    if (!args.json && !args.short && snapshot.sync.linked)
      console.log(pc.dim(`  synced ${ago(snapshot.sync.lastSyncedAt, now)} · ${snapshot.sync.pending} waiting`));
    if (!args.json && !args.short && snapshot.sync.authFailed)
      console.log(pc.yellow("  The server doesn't accept this login any more. Run `track login`."));
  },
});
