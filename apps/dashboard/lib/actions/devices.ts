"use server";

import { cookieOnlyHeaders } from "@track/auth";
import { TrackError } from "@track/core";
import { headers } from "next/headers";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/lib/actions/run";
import { authMode } from "@/lib/auth-mode";
import { describeUserAgent } from "@/lib/devices";
import { type RevokeDeviceInput, revokeDeviceInput, revokeOthersInput } from "@/lib/schemas";

/**
 * Logs one of the owner's devices out. The page only knows opaque ids, never tokens (a token is a working login, and
 * must not be put where a script in the page could read it): the token is looked up here, on the server.
 */
export async function revokeDeviceAction(input: RevokeDeviceInput): Promise<ActionResult<{ message: string }>> {
  return runAction(revokeDeviceInput, input, async () => {
    const { auth } = authMode();
    const sessions = await auth.api.listSessions({ headers: cookieOnlyHeaders(await headers()) });
    const device = sessions.find((s) => s.id === input.id);
    if (!device) throw new TrackError("That device is already logged out.");
    await auth.api.revokeSession({ body: { token: device.token }, headers: cookieOnlyHeaders(await headers()) });
    return { message: `Logged out ${describeUserAgent(device.userAgent).name}` };
  });
}

/** Logs out every login of yours but this browser's: other browsers and every machine that ran `track login`. */
export async function revokeOtherDevicesAction(): Promise<ActionResult<{ message: string }>> {
  return runAction(revokeOthersInput, {}, async () => {
    const { auth } = authMode();
    const before = await auth.api.listSessions({ headers: cookieOnlyHeaders(await headers()) });
    await auth.api.revokeOtherSessions({ headers: cookieOnlyHeaders(await headers()) });
    const ended = Math.max(before.length - 1, 0);
    return { message: ended === 1 ? "Logged out 1 other device" : `Logged out ${ended} other devices` };
  });
}
