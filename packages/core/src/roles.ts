import type { Permission } from "./actor";
import { PERMISSIONS } from "./actor";

/**
 * Organization-wide roles. A role is just a named set of permissions, so core never asks "is this an admin?", only
 * "may this actor do X?". Per-project roles (leading a project) come from the project's members, see `Actor.led`.
 */
export const ROLES = ["owner", "admin", "project_owner", "member"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  project_owner: "Project owner",
  member: "Member",
};

const everything = Object.keys(PERMISSIONS) as Permission[];

const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: everything,
  // Everything except what only the owner does: manage members and the organization (inviting is allowed).
  admin: everything.filter((p) => p !== "member:manage" && p !== "org:manage"),
  project_owner: ["entry:track", "project:create"],
  member: ["entry:track"],
};

export const isRole = (value: unknown): value is Role => typeof value === "string" && ROLES.includes(value as Role);

export const permissionsForRole = (role: Role): ReadonlySet<Permission> => new Set(ROLE_PERMISSIONS[role]);

/** Whether the role sees every project and every entry without being assigned (the whole organization). */
export const reachesEverything = (role: Role) => role === "owner" || role === "admin";
