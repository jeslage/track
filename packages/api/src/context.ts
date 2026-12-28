import type { Actor, Zone } from "@track/core";
import type { AccountHost } from "./commands/account";
import type { DeviceHost } from "./commands/device";
import type { PrefStore } from "./commands/preferences";
import type { TeamHost } from "./commands/team";

/**
 * Who asks and on whose clock: given by the transport (session on the server, the local user on the desktop), never by
 * the input.
 */
export type Ctx = {
  actor: Actor;
  zone: Zone;
  /** The organization's zone, in which reports cut days and months; default: `zone`. A server with accounts sets it. */
  reportZone?: Zone;
  /** Who is signed in, for showing (the server's session); the desktop app has no account. */
  account?: { name: string; email: string };
  /** The person's language, for the few results that carry formatted text (a period's label). Default "en". */
  locale?: string;
  /** Where display settings are kept; default: the machine's own, in the database. A server with accounts passes the user's. */
  prefs?: PrefStore;
  /** Members, invitations and assignments; only a server with accounts gives this. */
  team?: TeamHost;
  /** The signed-in person's own account (logins, password mail); only a server with accounts gives this. */
  accountHost?: AccountHost;
  /** Only a device with its own database gives this (the desktop app); it unlocks the sync methods. */
  device?: DeviceHost;
  /** The clock, replaceable in tests. */
  now?: () => Date;
};
