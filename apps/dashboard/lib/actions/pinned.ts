"use server";

import { setUserPinned, userPinned } from "@track/auth";
import { getMeta, getProject, setMeta, TrackError } from "@track/core";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/lib/actions/run";
import { MAX_PINNED, PINNED_META_KEY, parsePinned, togglePin } from "@/lib/pinned";
import { type TogglePinInput, togglePinInput } from "@/lib/schemas";

type Done = { message: string; pinned: boolean };

/**
 * Pins a project to this person's dashboard, or unpins it. Pins are personal (never synced): with accounts they are the
 * person's, without, the machine's (`meta`). Pinning needs a project this person can see (a foreign one "doesn't
 * exist"); unpinning always works, so a pin on a project that went away can be removed.
 */
export async function togglePinAction(input: TogglePinInput): Promise<ActionResult<Done>> {
  return runAction(togglePinInput, input, (v, actor, _zone, t) => {
    // Read what is stored now, not the request's cached session.
    const current = parsePinned(actor.userId ? userPinned(actor.userId) : getMeta(PINNED_META_KEY));
    const pinning = !current.includes(v.projectId);
    if (pinning) {
      if (!getProject(v.projectId, actor)) throw new TrackError(t("pinned.noProject"));
      if (current.length >= MAX_PINNED) throw new TrackError(t("pinned.tooMany", { max: MAX_PINNED }));
    }
    const json = JSON.stringify(togglePin(current, v.projectId));
    if (actor.userId) setUserPinned(actor.userId, json);
    else setMeta(PINNED_META_KEY, json);
    return { message: t(pinning ? "pinned.pinned" : "pinned.unpinned"), pinned: pinning };
  });
}
