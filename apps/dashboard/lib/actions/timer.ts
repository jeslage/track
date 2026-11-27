"use server";

import {
  type Actor,
  durationMs,
  findProjectByName,
  finishEntry,
  formatDuration,
  parseZonedInput,
  projectLabel,
  runningEntry,
  startEntry,
  switchEntry,
  TrackError,
  type Zone,
} from "@track/core";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/lib/actions/run";
import {
  type StartTimerInput,
  type StopTimerInput,
  type SwitchTimerInput,
  startTimerInput,
  stopTimerInput,
  switchTimerInput,
} from "@/lib/schemas";

type Done = { message: string };

/** The time typed for "when did you stop", on the person's clock; undefined when empty (now). */
const at = (zone: Zone, value: string) => (value ? parseZonedInput(zone, value) : undefined);

function projectOf(ref: string, actor: Actor) {
  const project = findProjectByName(ref, actor);
  if (!project) throw new TrackError(`No project '${ref}'.`);
  return project;
}

/** What was stopped, e.g. "Stopped MA-1 Site after 1h 5m" (or that it was too short to keep). */
function stoppedMessage(label: string, result: ReturnType<typeof finishEntry>) {
  const length = formatDuration(durationMs(result.entry));
  return result.discarded
    ? `Discarded ${label}: only ${length}, too short to keep`
    : `Stopped ${label} after ${length}`;
}

export async function startTimer(input: StartTimerInput): Promise<ActionResult<Done>> {
  return runAction(startTimerInput, input, (v, actor) => {
    const project = projectOf(v.project, actor);
    startEntry({ projectId: project.id, description: v.description, startedAt: new Date(), tags: project.tags }, actor);
    return { message: `Tracking ${projectLabel(project)}` };
  });
}

export async function stopTimer(input: StopTimerInput): Promise<ActionResult<Done>> {
  return runAction(stopTimerInput, input, (v, actor, zone) => {
    const running = runningEntry(actor);
    if (!running || running.id !== v.id) throw new TrackError("That timer is no longer running.");
    const result = finishEntry(running.id, at(zone, v.at) ?? new Date(), actor);
    return { message: stoppedMessage(projectLabel(running.project), result) };
  });
}

export async function switchTimer(input: SwitchTimerInput): Promise<ActionResult<Done>> {
  return runAction(switchTimerInput, input, (v, actor, zone) => {
    const project = projectOf(v.project, actor);
    const running = runningEntry(actor);
    const { stopped } = switchEntry(
      {
        projectId: project.id,
        description: v.description,
        startedAt: new Date(),
        stopAt: at(zone, v.at),
        tags: project.tags,
      },
      actor,
    );
    const was = running && stopped ? `${stoppedMessage(projectLabel(running.project), stopped)}. ` : "";
    return { message: `${was}Tracking ${projectLabel(project)}` };
  });
}
