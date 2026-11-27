import { confirm, intro, log, outro, text } from "@clack/prompts";
import {
  clock,
  deleteEntry,
  durationMs,
  formatDuration,
  normalizeTags,
  parseAt,
  projectLabel,
  updateEntry,
} from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { pickEntry, pickProject, shortId } from "../lib/pickers";
import { fail, guard, orFail } from "../lib/ui";

export default defineCommand({
  meta: { name: "edit", description: "Fix an entry: times, description, project or tags" },
  args: {
    id: { type: "positional", required: false, description: "Entry id from `track log` (picker if omitted)" },
    project: { type: "string", alias: "p", description: "Move to this project" },
    description: { type: "string", alias: "d", description: "New description" },
    start: { type: "string", description: "New start: 09:30 (on the entry's day), 2026-11-24T09:30, or '15m ago'" },
    end: { type: "string", description: "New end, same formats" },
    tag: { type: "string", alias: "t", description: "Replace tags (comma separated)" },
    delete: { type: "boolean", description: "Delete the entry" },
    yes: { type: "boolean", alias: "y", description: "Skip confirmations" },
  },
  async run({ args }) {
    intro(pc.inverse(" track edit "));
    const entry = await pickEntry(args.id);
    const day = new Date(entry.startedAt);
    const describe = () =>
      `${projectLabel(entry.project)} ${clock(entry.startedAt)}–${entry.endedAt ? clock(entry.endedAt) : "now"} (${formatDuration(durationMs(entry))})`;

    if (args.delete) {
      if (!args.yes && !guard(await confirm({ message: `Delete ${describe()}?` }))) fail("Cancelled.");
      deleteEntry(entry.id);
      return outro(`Deleted ${shortId(entry.id)}`);
    }

    const flagged = [args.project, args.description, args.start, args.end, args.tag].some((v) => v !== undefined);
    const prompt = async (message: string, initialValue: string) =>
      guard(await text({ message, initialValue, placeholder: "unchanged" }));

    let description = args.description;
    let startText = args.start;
    let endText = args.end;
    let projectId = args.project ? (await pickProject(args.project)).id : undefined;
    let tags = args.tag === undefined ? undefined : normalizeTags(args.tag);

    if (!flagged) {
      log.info(`Editing ${describe()}`);
      description = await prompt("Description", entry.description ?? "");
      startText = await prompt("Start", `${clock(entry.startedAt)}`);
      if (entry.endedAt) endText = await prompt("End", `${clock(entry.endedAt)}`);
      const project = guard(
        await confirm({ message: `Project is ${projectLabel(entry.project)}. Change it?`, initialValue: false }),
      )
        ? await pickProject()
        : undefined;
      projectId = project?.id;
      tags = normalizeTags(await prompt("Tags (comma separated)", entry.tags.join(", ")));
    }

    const set: Parameters<typeof updateEntry>[1] = {};
    const parse = (value: string, label: string) =>
      parseAt(value, new Date(), day) ?? fail(`Can't read ${label} '${value}'.`);
    if (description !== undefined && description !== (entry.description ?? "")) set.description = description || null;
    if (projectId && projectId !== entry.projectId) set.projectId = projectId;
    if (tags && tags.join(",") !== entry.tags.join(",")) set.tags = tags;
    // A prompt answer that is still the clock time shown is "unchanged": reading it back would lose the seconds, and
    // in the repeated hour when clocks go back it would pick the first of the two.
    const start =
      startText && startText !== clock(entry.startedAt) ? parse(startText, "start") : new Date(entry.startedAt);
    if (start.toISOString() !== entry.startedAt) set.startedAt = start.toISOString();
    if (endText && !(entry.endedAt && endText === clock(entry.endedAt))) {
      if (!entry.endedAt) fail("This entry is still running. Stop it first with: track stop");
      const end = parse(endText, "end");
      if (end.toISOString() !== entry.endedAt) set.endedAt = end.toISOString();
    }

    if (!Object.keys(set).length) return outro("Nothing changed.");

    const updated = orFail(() => updateEntry(entry.id, set));
    outro(`Updated ${shortId(updated.id)}: ${Object.keys(set).join(", ")}`);
  },
});
