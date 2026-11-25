import {
  durationMs,
  findProjectByName,
  finishEntry,
  normalizeTags,
  parseAt,
  projectKey,
  projectLabel,
  runningEntry,
  type StatusSnapshot,
  statusSnapshot,
  switchEntry,
  TrackError,
} from "@track/core";
import type { StartArgs } from "./tracking";

/** What `start`/`switch`/`stop --json` print: the new status plus what was stopped, if anything. */
export type ActionResult = StatusSnapshot & {
  stopped?: { key: string; project: string; durationMs: number; discarded: boolean };
};

/** Runs `fn` and prints its result as one JSON line. Any failure prints `{ "error": message }` and exits 1. */
export function runJson(fn: () => unknown): void {
  try {
    console.log(JSON.stringify(fn()));
  } catch (e) {
    console.log(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }));
    process.exit(1);
  }
}

/** Non-interactive start/switch for other tools: needs `-p`, never prompts, prints nothing but the result. */
export function startJson(args: StartArgs, switching: boolean): ActionResult {
  if (!args.project) throw new TrackError("--json needs a project: pass -p <key or name>.");
  const project = findProjectByName(args.project);
  if (!project) throw new TrackError(`Unknown project '${args.project}'.`);

  const now = new Date();
  const startedAt = args.at ? (parseAt(args.at, now) ?? fail(`Can't read time '${args.at}'.`)) : now;
  const running = runningEntry();
  if (running) {
    if (!switching && !args.yes)
      throw new TrackError(
        `Already tracking ${projectLabel(running.project)}. Use switch, or pass --yes to replace it.`,
      );
    if (startedAt < new Date(running.startedAt))
      throw new TrackError("The start time is before the running timer started.");
  }

  const { stopped } = switchEntry({
    projectId: project.id,
    description: args.description,
    startedAt,
    tags: args.tag === undefined ? project.tags : normalizeTags(args.tag),
  });
  return { ...statusSnapshot(), ...(running && stopped && stoppedSummary(running.project, stopped)) };
}

/** Non-interactive stop. `--at` is a clock time on the day the timer started, "10m ago" or an ISO time. */
export function stopJson(args: { at?: string }): ActionResult {
  const running = runningEntry();
  if (!running) throw new TrackError("Nothing is being tracked.");
  const now = new Date();
  const endedAt = args.at
    ? (parseAt(args.at, now, new Date(running.startedAt)) ?? fail(`Can't read time '${args.at}'.`))
    : now;
  const finished = finishEntry(running.id, endedAt); // before the snapshot, so it reflects the stop
  return { ...statusSnapshot(), ...stoppedSummary(running.project, finished) };
}

function stoppedSummary(
  project: Parameters<typeof projectKey>[0] & { name: string },
  s: { entry: Parameters<typeof durationMs>[0]; discarded: boolean },
) {
  return {
    stopped: {
      key: projectKey(project),
      project: project.name,
      durationMs: durationMs(s.entry),
      discarded: s.discarded,
    },
  };
}

function fail(message: string): never {
  throw new TrackError(message);
}
