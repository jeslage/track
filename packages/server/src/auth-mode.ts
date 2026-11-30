import { randomBytes } from "node:crypto";
import { type AuthOptions, actorFor, createAuth, ensureOrganization, membershipOf, ownerId } from "@track/auth";
import { adoptEntries, adoptOrganization, claimLocalRows, useSyncRole } from "@track/core";
import type { AuthConfig } from "./config";
import { sessionAuthenticator } from "./handler";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/**
 * Starts accounts mode in this process: creates the auth instance, and makes the process a sync server whose one
 * user is the owner. Opens the database, so call it when you are ready for that. If the owner exists already the
 * server role is set right away; otherwise it is set (and the server's earlier data adopted) the moment the first
 * account is created. Either way, data the server had before accounts existed becomes the owner's.
 */
export function startAuthMode(
  config: AuthConfig,
  formerUsers: (string | null)[],
  extra: Pick<AuthOptions, "plugins" | "deviceInterval" | "sendResetPassword"> = {},
) {
  const becomeOwner = (id: string) => {
    const orgId = ensureOrganization(id);
    useSyncRole({ kind: "server", userId: id, orgId });
    adoptEntries(id, formerUsers);
    adoptOrganization(orgId); // data from before the organization existed joins it (and is renumbered for devices)
    claimLocalRows();
  };
  const existing = ownerId();
  // Until there is an owner, the first account is up for grabs by whoever gets there first. On a server other people can
  // reach, creating it needs a code that only whoever runs the server can read (its log, or TRACK_SETUP_CODE).
  const reachable = !LOOPBACK.has(new URL(config.baseUrl).hostname);
  const setupCode = existing || !reachable ? undefined : (config.setupCode ?? randomBytes(9).toString("base64url"));
  if (setupCode) console.log(`[track] Setup code for creating the first account: ${setupCode}`);
  // Without a trusted address header no client address is believed, so the rate limits of sign-in, sign-up and the
  // password reset are one bucket for everybody: whoever hammers them locks everyone else out of them.
  if (reachable && !config.ipHeader && !config.trustedProxies)
    console.warn(
      "[track] Neither TRACK_TRUSTED_PROXIES nor TRACK_TRUSTED_IP_HEADER is set: the sign-in and password-reset rate limits are shared by everyone, so anybody can lock them for all. Behind a reverse proxy, set TRACK_TRUSTED_PROXIES to how many there are (usually 1), or TRACK_TRUSTED_IP_HEADER to a header your proxy overwrites with the client's address.",
    );
  const auth = createAuth({ ...config, ...extra, setupCode, onOwnerCreated: becomeOwner });
  if (existing) becomeOwner(existing);
  else useSyncRole({ kind: "server", userId: null, orgId: null });
  return {
    auth,
    authenticate: sessionAuthenticator(auth, (userId) => {
      const actor = actorFor(userId);
      const membership = membershipOf(userId);
      return actor && membership ? { actor, role: membership.role } : undefined;
    }),
    setupCode,
  };
}
