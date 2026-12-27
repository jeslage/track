import type { Actor, Zone } from "@track/core";

/** Who asks and on whose clock: given by the transport (session on the server, the local user on the desktop), never by the input. */
export type Ctx = { actor: Actor; zone: Zone };
