import type { Actor } from "./actor";
import type { SyncRole } from "./store";

/**
 * Process-wide settings that must be the same wherever core is loaded. A bundler (Next gives each route its own
 * server bundle) can load a module more than once, and a plain module variable would then differ per copy: a server
 * role registered by one route would be invisible to another. Keeping the state on `globalThis` makes it one.
 */
type State = { role: SyncRole; strict: boolean; defaultActor?: () => Actor | undefined };

const KEY = Symbol.for("track.core.state");
const holder = globalThis as unknown as Record<symbol, State | undefined>;

function shared(): State {
  const existing = holder[KEY];
  if (existing) return existing;
  const created: State = { role: { kind: "client" }, strict: false };
  holder[KEY] = created;
  return created;
}

export const state: State = shared();
