"use client";

import { toZonedInput, type Zone } from "@track/core/pure";
import { createContext, type ReactNode, useContext } from "react";

const ZoneContext = createContext<Zone | null>(null);

/** The zone this person's times are shown and typed in; set once in the layout, read by every time field. */
export function ZoneProvider({ zone, children }: { zone: Zone; children: ReactNode }) {
  return <ZoneContext.Provider value={zone}>{children}</ZoneContext.Provider>;
}

export function useZone(): Zone {
  const zone = useContext(ZoneContext);
  if (!zone) throw new Error("useZone needs <ZoneProvider>");
  return zone;
}

/** Now as a `datetime-local` value on the zone's clock, e.g. for an input's `max`. */
export const useNowInput = () => toZonedInput(useZone(), new Date());
