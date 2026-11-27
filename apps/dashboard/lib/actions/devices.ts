"use server";

import { cookieOnlyHeaders } from "@track/auth";
import { TrackError } from "@track/core";
import { headers } from "next/headers";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/lib/actions/run";
import { authMode } from "@/lib/auth-mode";
import { describeUserAgent } from "@/lib/devices";
import { type RevokeDeviceInput, revokeDeviceInput } from "@/lib/schemas";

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
