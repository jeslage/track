import {
  durationMs,
  findProjectByName,
  finishEntry,
  parseZonedInput,
  projectLabel,
  runningEntry,
  startEntry,
  switchEntry,
  TrackError,
  updateEntry,
  type Zone,
} from "@track/core";
import type {
  ResumeTimerInput,
  StartTimerInput,
  StopTimerInput,
  SwitchTimerInput,
  TimerDescriptionInput,
  TimerStartInput,
} from "@track/shared/schemas";
import type { Ctx } from "../context";
import { getLastTracked } from "../queries";

/** A timer that was ended: what it was, how long it ran, and whether it was too short to keep. */
export type Stopped = { label: string; durationMs: number; discarded: boolean };

/** The time typed for "when did you stop", on the person's clock; undefined when empty (now). */
const at = (zone: Zone, value: string) => (value ? parseZonedInput(zone, value) : undefined);

function projectOf(ref: string, ctx: Ctx) {
  const project = findProjectByName(ref, ctx.actor);
  if (!project) throw new TrackError(`No project '${ref}'.`, { code: "timer.noProject", params: { ref } });
  return project;
}

/** The running timer, or a "no longer running" error when the caller's view was stale. */
function runningOf(id: string, ctx: Ctx) {
  const running = runningEntry(ctx.actor);
  if (!running || running.id !== id)
    throw new TrackError("That timer is no longer running.", { code: "timer.notRunning" });
  return running;
}

const stoppedOf = (label: string, result: ReturnType<typeof finishEntry>): Stopped => ({
  label,
  durationMs: durationMs(result.entry),
  discarded: result.discarded,
});

export function startTimer(input: StartTimerInput, ctx: Ctx): { project: string } {
  const project = projectOf(input.project, ctx);
  startEntry({ projectId: project.id, description: input.description, startedAt: new Date() }, ctx.actor);
  return { project: projectLabel(project) };
}

export function stopTimer(input: StopTimerInput, ctx: Ctx): Stopped {
  const running = runningOf(input.id, ctx);
  const result = finishEntry(running.id, at(ctx.zone, input.at) ?? new Date(), ctx.actor);
  return stoppedOf(projectLabel(running.project), result);
}

/** Stops the running timer (if any) and starts another in one transaction: a refused start keeps the old one. */
export function switchTimer(input: SwitchTimerInput, ctx: Ctx): { project: string; stopped: Stopped | null } {
  const project = projectOf(input.project, ctx);
  const running = runningEntry(ctx.actor);
  const { stopped } = switchEntry(
    {
      projectId: project.id,
      description: input.description,
      startedAt: new Date(),
      stopAt: at(ctx.zone, input.at),
    },
    ctx.actor,
  );
  return {
    project: projectLabel(project),
    stopped: running && stopped ? stoppedOf(projectLabel(running.project), stopped) : null,
  };
}

export function setTimerDescription(input: TimerDescriptionInput, ctx: Ctx): { project: string; changed: boolean } {
  const running = runningOf(input.id, ctx);
  const project = projectLabel(running.project);
  if (input.description === (running.description ?? "")) return { project, changed: false };
  updateEntry(running.id, { description: input.description || null }, ctx.actor);
  return { project, changed: true };
}

export function shiftTimerStart(input: TimerStartInput, ctx: Ctx): { project: string } {
  const running = runningOf(input.id, ctx);
  const start = parseZonedInput(ctx.zone, input.start);
  if (!start) throw new TrackError("That timer is no longer running.", { code: "timer.notRunning" });
  updateEntry(running.id, { startedAt: start.toISOString() }, ctx.actor);
  return { project: projectLabel(running.project) };
}

/** Starts the project of the last tracked entry again, with its description. */
export function resumeLastTimer(_input: ResumeTimerInput, ctx: Ctx): { project: string } {
  const last = getLastTracked(ctx.actor);
  if (!last) throw new TrackError("There is nothing to resume yet.", { code: "timer.nothingToResume" });
  const project = projectOf(last.key, ctx);
  startEntry({ projectId: project.id, description: last.description ?? "", startedAt: new Date() }, ctx.actor);
  return { project: projectLabel(project) };
}
