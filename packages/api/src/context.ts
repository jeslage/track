import type { Actor, Zone } from "@track/core";

/**
 * Who asks and on whose clock: given by the transport (session on the server, the local user on the desktop), never by
 * the input.
 */
export type Ctx = {
  actor: Actor;
  zone: Zone;
  /** The person's language, for the few results that carry formatted text (a period's label). Default "en". */
  locale?: string;
  /** The clock, replaceable in tests. */
  now?: () => Date;
};
