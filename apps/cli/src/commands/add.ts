import { intro, outro } from "@clack/prompts";
import {
  addEntry,
  detect,
  durationMs,
  formatDuration,
  parseAt,
  parseDuration,
  projectLabel,
  runningEntry,
} from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { resolveProject } from "../lib/resolve";
import { fail } from "../lib/ui";

export default defineCommand({
  meta: { name: "add", description: "Add a finished entry by hand, e.g. track add 1h30 -p acme 'meeting'" },
  args: {
    duration: { type: "positional", required: true, description: "How long: 1h30, 45m, 2h" },
    description: { type: "positional", required: false, description: "What you did" },
    project: { type: "string", alias: "p", description: "Project name (default: detected from the directory)" },
    at: { type: "string", description: "When it started, e.g. 09:30 (default: it ended just now)" },
    date: { type: "string", description: "Day for --at, YYYY-MM-DD (default: today)" },
    tag: { type: "string", alias: "t", description: "Tag (comma separated)" },
    yes: { type: "boolean", alias: "y", description: "Accept detected defaults, no questions" },
  },
  async run({ args }) {
    intro(pc.inverse(" track add "));
    const ms = parseDuration(args.duration);
    if (!ms) fail(`Can't read duration '${args.duration}'. Try 1h30, 45m or 2h.`);

    const now = new Date();
    let startedAt = new Date(now.getTime() - ms);
    if (args.at) {
      const day = args.date ? new Date(`${args.date}T00:00`) : now;
      if (Number.isNaN(day.getTime())) fail("--date must look like 2026-11-24.");
      startedAt = parseAt(args.at, now, day) ?? fail(`Can't read time '${args.at}'.`);
    } else if (args.date) fail("--date needs --at (the start time on that day).");
    const endedAt = new Date(startedAt.getTime() + ms);
    if (endedAt > now) fail("That would end in the future.");

    const running = runningEntry();
    if (running && endedAt > new Date(running.startedAt))
      fail(
        `That overlaps the running timer (${projectLabel(running.project)}). Stop it first or pick an earlier time.`,
      );

    const project = await resolveProject(await detect(), { project: args.project, yes: args.yes });
    const tags = args.tag
      ?.split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const entry = addEntry({
      projectId: project.id,
      description: args.description,
      startedAt,
      endedAt,
      tags: tags ?? project.tags,
    });
    outro(`Added ${pc.bold(formatDuration(durationMs(entry)))} to ${pc.bold(projectLabel(project))}`);
  },
});
