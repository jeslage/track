import { type AuthOptions, createAuth, ownerId } from "@track/auth";
import { adoptEntries, claimLocalRows, useSyncRole } from "@track/core";
import type { AuthConfig } from "./config";
import { sessionAuthenticator } from "./handler";

/**
 * Starts accounts mode in this process: creates the auth instance, and makes the process a sync server whose one
 * user is the owner. Opens the database, so call it when you are ready for that. If the owner exists already the
 * server role is set right away; otherwise it is set (and the server's earlier data adopted) the moment the first
 * account is created. Either way, data the server had before accounts existed becomes the owner's.
 */
export function startAuthMode(
  config: AuthConfig,
  formerUsers: (string | null)[],
  extra: Pick<AuthOptions, "plugins" | "deviceInterval"> = {},
) {
  const becomeOwner = (id: string) => {
    useSyncRole({ kind: "server", userId: id, orgId: null });
    adoptEntries(id, formerUsers);
    claimLocalRows();
  };
  const auth = createAuth({
    ...config,
    ...extra,
    onOwnerCreated: becomeOwner,
  });
  const existing = ownerId();
  if (existing) becomeOwner(existing);
  else useSyncRole({ kind: "server", userId: null, orgId: null });
  return { auth, authenticate: sessionAuthenticator(auth) };
}
