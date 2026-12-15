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
  updateEntry,
  type Zone,
} from "@track/core";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/lib/actions/run";
import { getLastTracked } from "@/lib/data";
import type { Translate } from "@/lib/messages";
import {
  type ResumeTimerInput,
  resumeTimerInput,
  type StartTimerInput,
  type StopTimerInput,
  type SwitchTimerInput,
  startTimerInput,
  stopTimerInput,
  switchTimerInput,
  type TimerDescriptionInput,
  type TimerStartInput,
  timerDescriptionInput,
  timerStartInput,
} from "@/lib/schemas";

type Done = { message: string };

/** The time typed for "when did you stop", on the person's clock; undefined when empty (now). */
const at = (zone: Zone, value: string) => (value ? parseZonedInput(zone, value) : undefined);

function projectOf(ref: string, actor: Actor, t: Translate) {
  const project = findProjectByName(ref, actor);
  if (!project) throw new TrackError(t("timer.noProject", { ref }));
  return project;
}

/** What was stopped, e.g. "Stopped MA-1 Site after 1h 5m" (or that it was too short to keep). */
function stoppedMessage(label: string, result: ReturnType<typeof finishEntry>, t: Translate, tag: string) {
  const length = formatDuration(durationMs(result.entry), tag);
  return t(result.discarded ? "timer.discarded" : "timer.stopped", { label, length });
}

export async function startTimer(input: StartTimerInput): Promise<ActionResult<Done>> {
  return runAction(startTimerInput, input, (v, actor, _zone, t) => {
    const project = projectOf(v.project, actor, t);
    startEntry({ projectId: project.id, description: v.description, startedAt: new Date() }, actor);
    return { message: t("timer.tracking", { project: projectLabel(project) }) };
  });
}

export async function stopTimer(input: StopTimerInput): Promise<ActionResult<Done>> {
  return runAction(stopTimerInput, input, (v, actor, zone, t, _tr, tag) => {
    const running = runningEntry(actor);
    if (!running || running.id !== v.id) throw new TrackError(t("timer.notRunning"));
    const result = finishEntry(running.id, at(zone, v.at) ?? new Date(), actor);
    return { message: stoppedMessage(projectLabel(running.project), result, t, tag) };
  });
}

export async function switchTimer(input: SwitchTimerInput): Promise<ActionResult<Done>> {
  return runAction(switchTimerInput, input, (v, actor, zone, t, _tr, tag) => {
    const project = projectOf(v.project, actor, t);
    const running = runningEntry(actor);
    const { stopped } = switchEntry(
      {
        projectId: project.id,
        description: v.description,
        startedAt: new Date(),
        stopAt: at(zone, v.at),
      },
      actor,
    );
    const was = running && stopped ? stoppedMessage(projectLabel(running.project), stopped, t, tag) : "";
    const tracking = projectLabel(project);
    return {
      message: was ? t("timer.switched", { was, project: tracking }) : t("timer.tracking", { project: tracking }),
    };
  });
}

/** The running timer, or a "no longer running" error when the page was stale. */
function runningOf(id: string, actor: Actor, t: Translate) {
  const running = runningEntry(actor);
  if (!running || running.id !== id) throw new TrackError(t("timer.notRunning"));
  return running;
}

export async function setTimerDescription(input: TimerDescriptionInput): Promise<ActionResult<Done>> {
  return runAction(timerDescriptionInput, input, (v, actor, _zone, t) => {
    const running = runningOf(v.id, actor, t);
    if (v.description === (running.description ?? "")) return { message: t("timer.unchanged") };
    updateEntry(running.id, { description: v.description || null }, actor);
    return { message: t("timer.described", { project: projectLabel(running.project) }) };
  });
}

export async function shiftTimerStart(input: TimerStartInput): Promise<ActionResult<Done>> {
  return runAction(timerStartInput, input, (v, actor, zone, t) => {
    const running = runningOf(v.id, actor, t);
    const start = parseZonedInput(zone, v.start);
    if (!start) throw new TrackError(t("timer.notRunning"));
    updateEntry(running.id, { startedAt: start.toISOString() }, actor);
    return { message: t("timer.startMoved", { project: projectLabel(running.project) }) };
  });
}

export async function resumeLastTimer(input: ResumeTimerInput = {}): Promise<ActionResult<Done>> {
  return runAction(resumeTimerInput, input, (_v, actor, _zone, t) => {
    const last = getLastTracked(actor);
    if (!last) throw new TrackError(t("timer.nothingToResume"));
    const project = projectOf(last.key, actor, t);
    startEntry({ projectId: project.id, description: last.description ?? "", startedAt: new Date() }, actor);
    return { message: t("timer.tracking", { project: projectLabel(project) }) };
  });
}
