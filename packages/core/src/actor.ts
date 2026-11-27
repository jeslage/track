import { TrackError } from "./errors";
import { state } from "./state";

/**
 * Who is acting. Every mutation in core takes an optional trailing `actor` and checks it with `assertCan`; code checks
 * permissions, never role names. A role is just a named set of permissions, so new roles need no code changes here.
 * Per-project scope (assigned projects) is added later as an optional resource argument to `can`.
 */
export const PERMISSIONS = {
  "entry:track": "track time",
  "project:create": "create projects",
  "project:update": "edit projects",
  "project:delete": "delete projects",
  "client:manage": "manage clients",
} as const;

export type Permission = keyof typeof PERMISSIONS;

export type Actor = {
  /** null for the local user of a local-only install. */
  userId: string | null;
  orgId: string | null;
  permissions: ReadonlySet<Permission>;
};

/** The person at their own terminal or dashboard, with their own database: may do everything. */
export const LOCAL_ACTOR: Actor = {
  userId: null,
  orgId: null,
  permissions: new Set(Object.keys(PERMISSIONS) as Permission[]),
};

/** A signed-in owner of a server: all rights, and their own user id (an account, not "the local user"). */
export const ownerActor = (userId: string, orgId: string | null = null): Actor => ({
  userId,
  orgId,
  permissions: LOCAL_ACTOR.permissions,
});

/**
 * A server calls this once at startup: from then on a mutation without an explicit actor is a bug and throws,
 * instead of silently running with the local user's full rights.
 */
export function requireExplicitActors(on = true) {
  state.strict = on;
}

/** The given actor, or the local one when none was passed (never in strict mode). */
export function resolveActor(actor?: Actor): Actor {
  if (actor) return actor;
  if (state.strict) throw new Error("No actor given. In server mode every mutation needs one.");
  return LOCAL_ACTOR;
}

export const can = (actor: Actor, permission: Permission): boolean => actor.permissions.has(permission);

/** Throws a `TrackError` (shown to the user, like any rule) when the actor lacks the permission. Returns the actor. */
export function assertCan(actor: Actor | undefined, permission: Permission): Actor {
  const resolved = resolveActor(actor);
  if (!can(resolved, permission)) throw new TrackError(`You don't have permission to ${PERMISSIONS[permission]}.`);
  return resolved;
}
