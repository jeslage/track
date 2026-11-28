import { TrackError } from "./errors";
import { state } from "./state";

/**
 * Who is acting. Every mutation in core takes an optional trailing `actor` and checks it with `assertCan`; code checks
 * permissions, never role names. A role is just a named set of permissions, so new roles need no code changes here.
 * Scope: an actor with a `userId` (an account on a server) is scoped. It sees its organization's rows, its own entries
 * (plus everyone's on projects it leads, or all of them with `entry:read-all`), and only the projects it is assigned
 * to. The local actor (no `userId`) is not scoped. See `scope.ts`.
 */
export const PERMISSIONS = {
  "entry:track": "track time",
  "project:create": "create projects",
  "project:create-in-client": "create projects for clients you lead",
  "project:update": "edit projects",
  "project:delete": "delete projects",
  "client:manage": "manage clients",
  "entry:read-all": "see everyone's entries",
  "project:assign": "assign people to projects",
  "member:invite": "invite people",
  "member:manage": "manage members",
  "org:manage": "manage the organization",
  "org:update": "change the organization's settings",
} as const;

export type Permission = keyof typeof PERMISSIONS;

export type Actor = {
  /** null for the local user of a local-only install. */
  userId: string | null;
  orgId: string | null;
  permissions: ReadonlySet<Permission>;
  /** Projects this actor may work on: every one, or just these ids. Leading a project implies being assigned. */
  assigned: ReadonlySet<string> | "all";
  /** Projects this actor leads: there it may edit the project, assign people and see everyone's entries. */
  led: ReadonlySet<string>;
  /** Clients this actor works for (member or lead): all their projects are in `assigned`. */
  assignedClients: ReadonlySet<string>;
  /** Clients this actor leads: it may create projects under them, and leads every project of them (`led`). */
  ledClients: ReadonlySet<string>;
};

/** The person at their own terminal or dashboard, with their own database: may do everything. */
export const LOCAL_ACTOR: Actor = {
  userId: null,
  orgId: null,
  permissions: new Set(Object.keys(PERMISSIONS) as Permission[]),
  assigned: "all",
  led: new Set(),
  assignedClients: new Set(),
  ledClients: new Set(),
};

/** A signed-in owner of a server: all rights, and their own user id (an account, not "the local user"). */
export const ownerActor = (userId: string, orgId: string | null = null): Actor => ({
  userId,
  orgId,
  permissions: LOCAL_ACTOR.permissions,
  assigned: "all",
  led: new Set(),
  assignedClients: new Set(),
  ledClients: new Set(),
});

/**
 * A server calls this once at startup: from then on a mutation without an explicit actor is a bug and throws,
 * instead of silently running with the local user's full rights.
 */
export function requireExplicitActors(on = true) {
  state.strict = on;
}

/**
 * A device linked to a team server acts, when no actor is passed, as what the server says its person may do (the CLI
 * registers `linkActor` from sync-client): a member's local `track project add` is then refused instead of creating a
 * row the server would reject. Called each time, so it follows the latest sync.
 */
export function useDefaultActor(find: (() => Actor | undefined) | undefined) {
  state.defaultActor = find;
}

/** The given actor, or the device's own (see `useDefaultActor`), or the local one (never in strict mode). */
export function resolveActor(actor?: Actor): Actor {
  if (actor) return actor;
  if (state.strict) throw new Error("No actor given. In server mode every mutation needs one.");
  return state.defaultActor?.() ?? LOCAL_ACTOR;
}

/** Permissions that leading a project grants for that project alone. */
const LEAD_GRANTS: ReadonlySet<Permission> = new Set(["project:update", "project:assign", "entry:read-all"]);

/** Whether the actor has the permission, org-wide or, for a project it leads, on that project. */
export const can = (
  actor: Actor,
  permission: Permission,
  resource?: { projectId?: string; clientId?: string | null },
): boolean =>
  actor.permissions.has(permission) ||
  (LEAD_GRANTS.has(permission) &&
    ((!!resource?.projectId && actor.led.has(resource.projectId)) ||
      (!!resource?.clientId && actor.ledClients.has(resource.clientId))));

/** Throws a `TrackError` (shown to the user, like any rule) when the actor lacks the permission. Returns the actor. */
export function assertCan(
  actor: Actor | undefined,
  permission: Permission,
  resource?: { projectId?: string; clientId?: string | null },
): Actor {
  const resolved = resolveActor(actor);
  if (!can(resolved, permission, resource))
    throw new TrackError(`You don't have permission to ${PERMISSIONS[permission]}.`);
  return resolved;
}

/**
 * Whether the actor may create a project under the client (or under none): the organization-wide right, or the
 * client-scoped one for a client it leads. Only being assigned to a project of the client doesn't count.
 */
export const canCreateProject = (actor: Actor, clientId?: string | null): boolean =>
  actor.permissions.has("project:create") ||
  (!!clientId && actor.permissions.has("project:create-in-client") && actor.ledClients.has(clientId));

/** Throws a `TrackError` unless `canCreateProject`. The same answer for a client the actor can't see. */
export function assertCanCreateProject(actor: Actor | undefined, clientId?: string | null): Actor {
  const resolved = resolveActor(actor);
  if (canCreateProject(resolved, clientId)) return resolved;
  if (resolved.permissions.has("project:create-in-client"))
    throw new TrackError("You can only create projects for clients you lead.");
  throw new TrackError(`You don't have permission to ${PERMISSIONS["project:create"]}.`);
}
