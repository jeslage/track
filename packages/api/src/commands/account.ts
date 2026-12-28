// Your own account on a server with accounts: who you are, your logins (browsers and machines that ran `track login`),
// and the mailed link to change the password. It needs the server's auth, so it goes through `AccountHost` on the
// context, built for one request by packages/server/src/account.ts. Without it (the desktop app, no accounts): refused.

import { TrackError } from "@track/core";
import type { Ctx } from "../context";

export type AccountView = {
  name: string;
  email: string;
  /** The role in the organization, e.g. "owner". */
  role: string;
  organization: string;
  /** The server can send mail: the password card can mail a link. */
  mailOn: boolean;
};

export type DeviceView = {
  id: string;
  name: string;
  kind: "cli" | "browser" | "unknown";
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  current: boolean;
};

/** The zone reports cut days and months in, and whether this person may change it (`org:update`). */
export type OrgZoneView = { zone: string; canEdit: boolean };

export type AccountHost = {
  organizationZone(): OrgZoneView;
  setOrganizationZone(zone: string): { zone: string };
  details(): AccountView;
  devices(): DeviceView[];
  revokeDevice(id: string): { name: string };
  /** Ends every login but this one; resolves to how many were ended. */
  revokeOthers(): Promise<{ count: number }>;
  /** Mails the person a link to choose a new password. Throws a `TrackError` saying why not. */
  emailPasswordLink(): Promise<{ email: string }>;
};

const host = (ctx: Ctx): AccountHost => {
  if (!ctx.accountHost) throw new TrackError("Accounts need a server with accounts.", { code: "team.needAccounts" });
  return ctx.accountHost;
};

export const accountView = (_i: unknown, c: Ctx) => host(c).details();
export const orgZone = (_i: unknown, c: Ctx) => host(c).organizationZone();
export const setOrgZone = (i: { zone: string }, c: Ctx) => host(c).setOrganizationZone(i.zone);
export const devices = (_i: unknown, c: Ctx) => host(c).devices();
export const revokeDevice = (i: { id: string }, c: Ctx) => host(c).revokeDevice(i.id);
export const revokeOthers = (_i: unknown, c: Ctx) => host(c).revokeOthers();
export const emailPasswordLink = (_i: unknown, c: Ctx) => host(c).emailPasswordLink();
