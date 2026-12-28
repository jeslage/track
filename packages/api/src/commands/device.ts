// Syncing this computer with a track server: login (the device flow, or a shared token), a sync, logout. These belong to
// a device that holds its own database (the desktop app), never to a server, so they only work when the transport gives
// the context a `device` (see `deviceMethod` in methods.ts); the HTTP server never does.

import {
  clearAuthFailed,
  explain,
  forgetLinkScope,
  isInsecure,
  linkedUserId,
  linkRole,
  normalizeUrl,
  pendingCount,
  readLink,
  removeLink,
  resetSync,
  runSync,
  type ServerLink,
  type SyncSummary,
  syncMode,
  syncState,
  TrackError,
  transportFor,
  writeLink,
} from "@track/core";
import { type DeviceCode, DeviceFlowError, deviceLogin, signOut } from "@track/sync";
import type { Ctx } from "../context";

/** What this computer lends the API: how to open a page for the person, and its name on the server's device list. */
export type DeviceHost = {
  openUrl(url: string): void;
  userAgent: string;
};

export type SyncStatus = {
  loggedIn: boolean;
  /** The server's address, when logged in. */
  url: string | null;
  lastSyncedAt: string | null;
  /** Rows waiting to go up. */
  pending: number;
  mode: "online" | "local";
  role: string | null;
  /** The server refused our login (revoked or expired): log in again. */
  authFailed: boolean;
};

const host = (ctx: Ctx): DeviceHost => {
  if (!ctx.device)
    throw new TrackError("Syncing is only available in the app on your computer.", { code: "sync.unavailable" });
  return ctx.device;
};

export function syncStatus(_input: unknown, ctx: Ctx): SyncStatus {
  host(ctx);
  const link = readLink();
  const state = syncState();
  return {
    loggedIn: !!link,
    url: link?.url ?? null,
    lastSyncedAt: state.lastSyncedAt,
    pending: state.linked ? pendingCount() : 0,
    mode: syncMode(),
    role: linkRole(),
    authFailed: state.authFailed !== null,
  };
}

/** A login in progress: the code shown to the person, and the token once they approved it. */
let pending: { url: string; token: Promise<string>; settled?: string } | undefined;

export type LoginCode = Pick<DeviceCode, "userCode" | "verificationUri" | "expiresInSeconds"> & { insecure: boolean };

/** Starts the browser login: opens the server's page and returns the code to type there. */
export async function loginStart(input: { url: string }, ctx: Ctx): Promise<LoginCode> {
  const device = host(ctx);
  const url = normalizeUrl(input.url);
  try {
    const code = await new Promise<DeviceCode>((resolve, reject) => {
      const token = deviceLogin({ url, userAgent: device.userAgent, onCode: resolve }).then((r) => r.token);
      const entry = { url, token, settled: undefined as string | undefined };
      pending = entry;
      token.then((t) => {
        entry.settled = t;
      }, reject);
      // A flow that fails before it shows a code rejects the call; later failures surface in `loginFinish`.
      token.catch(() => {});
    });
    // The page without the code: it is typed, never slipped in through a link.
    device.openUrl(code.verificationUri);
    return {
      userCode: code.userCode,
      verificationUri: code.verificationUri,
      expiresInSeconds: code.expiresInSeconds,
      insecure: isInsecure(url),
    };
  } catch (e) {
    pending = undefined;
    throw flowError(e);
  }
}

function flowError(e: unknown): unknown {
  if (!(e instanceof DeviceFlowError)) return e;
  if (e.code === "not_accounts") return new TrackError(e.message, { code: "sync.needsToken" });
  return new TrackError(e.message);
}

export type Connected = { host: string; label: string; summary: SyncSummary };

/** Waits for the approval, checks the account and the server, stores the login and syncs once. */
export async function loginFinish(input: { uploadExisting?: boolean }, ctx: Ctx): Promise<Connected> {
  host(ctx);
  const wait = pending;
  if (!wait) throw new TrackError("There is no login in progress.", { code: "sync.noLogin" });
  let token: string;
  try {
    token = wait.settled ?? (await wait.token);
  } catch (e) {
    pending = undefined;
    throw flowError(e);
  }
  const result = await connect({ url: wait.url, token }, input.uploadExisting === true);
  pending = undefined;
  return result;
}

/** A server without accounts: the shared token instead of the browser. */
export async function loginToken(
  input: { url: string; token: string; uploadExisting?: boolean },
  ctx: Ctx,
): Promise<Connected> {
  host(ctx);
  return connect({ url: normalizeUrl(input.url), token: input.token.trim() }, input.uploadExisting === true);
}

async function connect(link: ServerLink, uploadExisting: boolean): Promise<Connected> {
  let me: Awaited<ReturnType<ReturnType<typeof transportFor>["me"]>>;
  try {
    me = await transportFor(link).me();
  } catch (e) {
    throw explain(e);
  }
  const linked = syncState().serverId;
  if (linked && linked !== me.serverId)
    throw new TrackError("This database is linked to a different server.", { code: "sync.differentServer" });
  const pinned = linkedUserId();
  if (pinned && pinned !== me.userId)
    throw new TrackError("This database is linked to a different account.", { code: "sync.differentAccount" });
  // A database that never synced holds everything the first sync uploads: make sure that is meant.
  const waiting = linked ? 0 : pendingCount();
  const where = new URL(link.url).host;
  if (waiting > 0 && !uploadExisting)
    throw new TrackError(`This database has ${waiting} items that will be uploaded to ${where}.`, {
      code: "sync.uploadConfirm",
      params: { count: waiting, host: where },
    });
  writeLink(link);
  clearAuthFailed();
  const summary = await runSync(link);
  return { host: where, label: me.label ?? me.userId, summary };
}

export async function syncRun(_input: unknown, ctx: Ctx): Promise<SyncSummary> {
  host(ctx);
  const link = readLink();
  if (!link) throw new TrackError("Not logged in.", { code: "sync.notLoggedIn" });
  return runSync(link);
}

/** Stops syncing. `reset` also forgets the server, so everything here goes up again to the next one. */
export async function logout(input: { reset?: boolean }, ctx: Ctx): Promise<{ wasLoggedIn: boolean }> {
  const device = host(ctx);
  const link = readLink();
  if (link) await signOut({ url: link.url, token: link.token, userAgent: device.userAgent });
  const had = removeLink();
  forgetLinkScope();
  if (input.reset) resetSync();
  return { wasLoggedIn: had };
}
