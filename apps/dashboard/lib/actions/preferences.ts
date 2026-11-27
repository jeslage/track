"use server";

import { setOrganizationZone, setUserZone } from "@track/auth";
import { deleteMeta, setMeta, TrackError, ZONE_META_KEY } from "@track/core";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/lib/actions/run";
import { type ZoneInput, zoneInput } from "@/lib/schemas";

type Done = { message: string };

/**
 * The zone this person's times are shown and typed in. With accounts it is theirs (empty = follow the browser); on a
 * machine without accounts it is the one setting of that machine (empty = the device's own), the same one
 * `track config timezone` writes.
 */
export async function setDisplayZoneAction(input: ZoneInput): Promise<ActionResult<Done>> {
  return runAction(zoneInput, input, (v, actor) => {
    // An account (it has a user id) keeps its own zone; the local user of a machine without accounts keeps the machine's.
    if (actor.userId) setUserZone(actor.userId, v.zone || null);
    else if (v.zone) setMeta(ZONE_META_KEY, v.zone);
    else deleteMeta(ZONE_META_KEY);
    return { message: v.zone ? `Times are shown in ${v.zone}` : "Times follow your browser" };
  });
}

/** The zone team reports and exports cut days and months in. Needs `org:update` (core checks it). */
export async function setOrganizationZoneAction(input: ZoneInput): Promise<ActionResult<Done>> {
  return runAction(zoneInput, input, (v, actor) => {
    if (!actor.userId) throw new TrackError("Reports follow your own zone when there are no accounts.");
    if (!v.zone) throw new TrackError("Choose a time zone from the list.");
    setOrganizationZone(v.zone, actor);
    return { message: `Reports are cut in ${v.zone}` };
  });
}
