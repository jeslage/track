import { confirm, log, select, text } from "@clack/prompts";
import {
  type Detected,
  dayKey,
  detect,
  durationMs,
  type EntryWithProject,
  finishEntry,
  formatDuration,
  isForgotten,
  localZone,
  normalizeTags,
  parseAt,
  projectLabel,
  runningEntry,
  startEntry,
} from "@track/core";
import pc from "picocolors";
import { resolveProject } from "./resolve";
import { fail, guard, orFail } from "./ui";

const parseTags = (raw?: string) => (raw === undefined ? undefined : normalizeTags(raw));

/**
 * When a timer ends. Normally `fallback`; a timer that has been running suspiciously long
 * (forgotten overnight?) asks when work actually stopped, unless `yes` or a time was given.
 */
export async function chooseStopTime(running: EntryWithProject, fallback: Date, yes?: boolean): Promise<Date> {
  if (yes || !process.stdin.isTTY || !isForgotten(running, fallback)) return fallback;
  const elapsed = formatDuration(durationMs(running, fallback));
  log.warn(`${projectLabel(running.project)} has been running for ${elapsed}. Forgot to stop it?`);
  const choice = guard(
    await select({
      message: "When did you stop working?",
      options: [
        { value: "now", label: `Just now (${elapsed} total)` },
        { value: "time", label: "At a time I enter…" },
      ],
    }),
  );
  if (choice === "now") return fallback;
  const started = new Date(running.startedAt);
  const answer = guard(
    await text({
      message: `Stop time (e.g. 17:30 on ${dayKey(localZone(), started)}, or '2h ago')`,
      validate: (v) => {
        const at = parseAt(v ?? "", fallback, started);
        if (!at) return "Can't read that time.";
        if (at < started) return "That's before the start.";
        if (at > fallback) return "That's in the future.";
      },
    }),
  );
  return parseAt(answer, fallback, started)!;
}

export type StartArgs = {
  description?: string;
  project?: string;
  client?: string;
  tag?: string;
  at?: string;
  new?: boolean;
  yes?: boolean;
};

/** Shared by `track start` (asks before replacing a running timer) and `track switch` (replaces it). */
export async function startTracking(args: StartArgs, switching: boolean): Promise<void> {
  const now = new Date();
  const startedAt = args.at ? (parseAt(args.at, now) ?? fail(`Can't read time '${args.at}'.`)) : now;
  const tags = parseTags(args.tag);

  const found: Detected = await detect();
  const project = await resolveProject(found, {
    project: args.project,
    client: args.client,
    tag: tags,
    yes: args.yes,
    new: args.new,
  });

  const running = runningEntry();
  if (running) {
    if (startedAt < new Date(running.startedAt)) fail("The start time is before the running timer started.");
    const elapsed = formatDuration(durationMs(running, startedAt));
    const message = `Already tracking ${projectLabel(running.project)} (${elapsed}). Stop it and start a new one?`;
    if (!switching && !args.yes && !guard(await confirm({ message }))) fail("Cancelled.");
    const endedAt = await chooseStopTime(running, startedAt, args.yes);
    const { entry, discarded } = finishEntry(running.id, endedAt);
    const length = formatDuration(durationMs(entry));
    log.info(
      discarded
        ? `Discarded ${projectLabel(running.project)}: only ${length}, too short to keep.`
        : `Stopped ${projectLabel(running.project)} after ${length}.`,
    );
  }

  orFail(() =>
    startEntry({
      projectId: project.id,
      description: args.description,
      startedAt,
      branch: found.branch,
      tags: tags ?? project.tags,
    }),
  );
  const client = project.client ? ` ${pc.dim(`· ${project.client.name}`)}` : "";
  log.success(`Tracking ${pc.bold(projectLabel(project))}${client}${args.description ? ` – ${args.description}` : ""}`);
}
