"use server";

import * as timer from "@track/api/commands/timer";
import { formatDuration } from "@track/core";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/lib/actions/run";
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

// The rules live in @track/api (data only); these wrap them with the session and word the result.

type Done = { message: string };

/** What was stopped, e.g. "Stopped MA-1 Site after 1h 5m" (or that it was too short to keep). */
function stoppedMessage(s: timer.Stopped, t: Translate, tag: string) {
  const length = formatDuration(s.durationMs, tag);
  return t(s.discarded ? "timer.discarded" : "timer.stopped", { label: s.label, length });
}

export async function startTimer(input: StartTimerInput): Promise<ActionResult<Done>> {
  return runAction(startTimerInput, input, (v, actor, zone, t) => {
    const { project } = timer.startTimer(v, { actor, zone });
    return { message: t("timer.tracking", { project }) };
  });
}

export async function stopTimer(input: StopTimerInput): Promise<ActionResult<Done>> {
  return runAction(stopTimerInput, input, (v, actor, zone, t, _tr, tag) => ({
    message: stoppedMessage(timer.stopTimer(v, { actor, zone }), t, tag),
  }));
}

export async function switchTimer(input: SwitchTimerInput): Promise<ActionResult<Done>> {
  return runAction(switchTimerInput, input, (v, actor, zone, t, _tr, tag) => {
    const { project, stopped } = timer.switchTimer(v, { actor, zone });
    if (!stopped) return { message: t("timer.tracking", { project }) };
    return { message: t("timer.switched", { was: stoppedMessage(stopped, t, tag), project }) };
  });
}

export async function setTimerDescription(input: TimerDescriptionInput): Promise<ActionResult<Done>> {
  return runAction(timerDescriptionInput, input, (v, actor, zone, t) => {
    const { project, changed } = timer.setTimerDescription(v, { actor, zone });
    return { message: changed ? t("timer.described", { project }) : t("timer.unchanged") };
  });
}

export async function shiftTimerStart(input: TimerStartInput): Promise<ActionResult<Done>> {
  return runAction(timerStartInput, input, (v, actor, zone, t) => {
    const { project } = timer.shiftTimerStart(v, { actor, zone });
    return { message: t("timer.startMoved", { project }) };
  });
}

export async function resumeLastTimer(input: ResumeTimerInput = {}): Promise<ActionResult<Done>> {
  return runAction(resumeTimerInput, input, (v, actor, zone, t) => {
    const { project } = timer.resumeLastTimer(v, { actor, zone });
    return { message: t("timer.tracking", { project }) };
  });
}
