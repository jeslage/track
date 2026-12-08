"use server";

import { cookieOnlyHeaders, endSession } from "@track/auth";
import { TrackError } from "@track/core";
import { headers } from "next/headers";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/lib/actions/run";
import { authMode } from "@/lib/auth-mode";
import { describeUserAgent } from "@/lib/devices";
import { type RevokeDeviceInput, revokeDeviceInput, revokeOthersInput } from "@/lib/schemas";

/**
 * Logs one of the owner's devices out. The page only knows opaque ids, never tokens (a token is a working login, and
 * must not be put where a script in the page could read it, and the database holds only their hashes anyway): the
 * login is found among the caller's own sessions here, on the server, and ended by its id.
 */
export async function revokeDeviceAction(input: RevokeDeviceInput): Promise<ActionResult<{ message: string }>> {
  return runAction(revokeDeviceInput, input, async (_v, _actor, _zone, t) => {
    const { auth } = authMode();
    const sessions = await auth.api.listSessions({ headers: cookieOnlyHeaders(await headers()) });
    const device = sessions.find((s) => s.id === input.id);
    if (!device) throw new TrackError(t("devices.alreadyLoggedOut"));
    endSession(device.id);
    return { message: t("devices.loggedOut", { name: describeUserAgent(device.userAgent).name }) };
  });
}

/** Logs out every login of yours but this browser's: other browsers and every machine that ran `track login`. */
export async function revokeOtherDevicesAction(): Promise<ActionResult<{ message: string }>> {
  return runAction(revokeOthersInput, {}, async (_v, _actor, _zone, t) => {
    const { auth } = authMode();
    const before = await auth.api.listSessions({ headers: cookieOnlyHeaders(await headers()) });
    await auth.api.revokeOtherSessions({ headers: cookieOnlyHeaders(await headers()) });
    const ended = Math.max(before.length - 1, 0);
    return { message: t("devices.loggedOutOthers", { count: ended }) };
  });
}
