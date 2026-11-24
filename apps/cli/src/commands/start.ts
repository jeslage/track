import { confirm, intro, log, outro } from "@clack/prompts";
import { detect, durationMs, formatDuration, parseAt, runningEntry, startEntry, stopEntry } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { resolveProject } from "../lib/resolve";
import { fail, guard } from "../lib/ui";

export default defineCommand({
  meta: { name: "start", description: "Start tracking time for the project in the current directory" },
  args: {
    description: { type: "positional", required: false, description: "What you're working on" },
    project: { type: "string", alias: "p", description: "Project name (overrides detection)" },
    client: { type: "string", alias: "c", description: "Client for a new project" },
    tag: { type: "string", alias: "t", description: "Tag (comma separated)" },
    at: { type: "string", description: 'Start time, e.g. 09:30 or "15m ago"' },
    new: { type: "boolean", description: "Set up another project for this repo" },
    yes: { type: "boolean", alias: "y", description: "Accept detected defaults, no questions" },
  },
  async run({ args }) {
    intro(pc.inverse(" track start "));
    const now = new Date();
    const startedAt = args.at ? (parseAt(args.at, now) ?? fail(`Can't read time '${args.at}'.`)) : now;
    const tags = args.tag
      ? args.tag
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
      : undefined;

    const found = await detect();
    const project = await resolveProject(found, {
      project: args.project,
      client: args.client,
      tag: tags,
      yes: args.yes,
      new: args.new,
    });

    const running = runningEntry();
    if (running) {
      const elapsed = formatDuration(durationMs(running));
      const message = `Already tracking ${running.project.name} (${elapsed}). Stop it and start a new one?`;
      if (!args.yes && !guard(await confirm({ message }))) fail("Cancelled.");
      stopEntry(running.id, startedAt);
      log.info(`Stopped ${running.project.name} after ${elapsed}.`);
    }

    startEntry({
      projectId: project.id,
      description: args.description,
      startedAt,
      branch: found.branch,
      tags: tags ?? project.tags,
    });
    const client = project.client ? ` ${pc.dim(`· ${project.client.name}`)}` : "";
    outro(`Tracking ${pc.bold(project.name)}${client}${args.description ? ` – ${args.description}` : ""}`);
  },
});
