import type { EntryRow, PushNote, RejectReason } from "./protocol";
import { isRunning, resolveRunning } from "./running";

/** What a member may do, as the server resolved it for this request. */
export type SyncScope = {
  /** Permission names (core's), e.g. `entry:track`, `project:create`. */
  permissions: string[];
  /** The projects they may work on: "all" for owners and admins, otherwise the assigned ones. */
  projects: string[] | "all";
  /** The projects they lead (they may edit those). */
  led: string[];
  /** The clients they work for (all those projects are in `projects`). Additive: absent means none. */
  clients?: string[];
  /** The clients they lead: they may create projects under them. Additive: absent means none. */
  ledClients?: string[];
};

/** Who is pushing: the authenticated user and their organization (null on a single-user server without one). */
export type SyncActor = {
  userId: string;
  orgId: string | null;
  /** What to call this user (their email), for `whoami`; the id means nothing to a person. */
  label?: string | null;
  /** Their organization role, for `whoami`. */
  role?: string;
  /** Their role's rights and projects. Without it (the shared-token server's one user) they may do everything. */
  scope?: SyncScope;
};

/** What the server does with one pushed entry. The caller stores it (assigning `serverSeq`) and answers. */
export type PushDecision =
  | { kind: "reject"; reason: RejectReason }
  /** The server's row is newer: nothing is written, the client gets `stored` back. */
  | { kind: "keep"; stored: EntryRow }
  /** Identical to what the server has (a replay): nothing is written. */
  | { kind: "noop"; stored: EntryRow }
  /** Store `row` (its `serverSeq` is for the store to assign), and also store the `also` rows. */
  | { kind: "write"; row: EntryRow; also: EntryRow[]; notes: PushNote[]; rewritten: boolean };

/** A client clock this far ahead of the server's is treated as the server's now. */
export const FUTURE_TOLERANCE_MS = 5 * 60_000;

const ms = Date.parse;

/** Same content, ignoring the sequence number (the client may not know it yet). */
function sameEntry(a: EntryRow, b: EntryRow): boolean {
  const keys = Object.keys(a) as (keyof EntryRow)[];
  return keys.every((k) => {
    if (k === "serverSeq") return true;
    return k === "tags" ? a.tags.join("\u0000") === b.tags.join("\u0000") : a[k] === b[k];
  });
}

const foreign = (row: Pick<EntryRow, "userId" | "orgId">, actor: SyncActor) =>
  (row.userId !== null && row.userId !== actor.userId) || (row.orgId !== null && row.orgId !== actor.orgId);

/**
 * The server's rules for one pushed entry, as a pure function of the facts the caller looked up:
 * - `stored`: the server's row with this id, if any.
 * - `parentKnown`: the project exists on the server (a deleted project still counts).
 * - `allowed`: this user may track on it (assigned, and allowed to track at all); default true.
 * - `otherRunning`: the user's running entry on the server, if any (the caller may pass the entry itself).
 * - `now`: the server's time (ISO), used for clamping and for rows the server changes.
 *
 * Entries have one writer, their owner, so the newer `updatedAt` wins (a delete wins a tie). A running timer that
 * clashes with another one is settled by `resolveRunning`.
 */
export function resolveEntryPush(input: {
  incoming: EntryRow;
  stored: EntryRow | undefined;
  actor: SyncActor;
  parentKnown: boolean;
  allowed?: boolean;
  otherRunning: EntryRow | undefined;
  now: string;
}): PushDecision {
  const { incoming, stored, actor, parentKnown, otherRunning, now } = input;
  if (foreign(incoming, actor) || (stored && foreign(stored, actor))) return { kind: "reject", reason: "forbidden" };
  const impossible =
    (incoming.endedAt !== null && ms(incoming.endedAt) < ms(incoming.startedAt)) ||
    ms(incoming.startedAt) > ms(now) + FUTURE_TOLERANCE_MS;
  if (impossible) return { kind: "reject", reason: "invalid" };
  if (!parentKnown) return { kind: "reject", reason: "missing_parent" };
  if (input.allowed === false) return { kind: "reject", reason: "forbidden" };

  const tooFarAhead = ms(incoming.updatedAt) > ms(now) + FUTURE_TOLERANCE_MS;
  let row: EntryRow = {
    ...incoming,
    userId: actor.userId,
    orgId: actor.orgId,
    updatedAt: tooFarAhead ? now : incoming.updatedAt,
    serverSeq: null,
  };

  if (stored) {
    if (sameEntry(stored, row)) return { kind: "noop", stored };
    const [incomingAt, storedAt] = [ms(row.updatedAt), ms(stored.updatedAt)];
    if (incomingAt < storedAt) return { kind: "keep", stored };
    if (incomingAt === storedAt && (stored.deletedAt !== null || row.deletedAt === null))
      return { kind: "keep", stored };
  }

  const also: EntryRow[] = [];
  const notes: PushNote[] = [];
  if (isRunning(row) && otherRunning && otherRunning.id !== row.id) {
    const clash = resolveRunning({ incoming: row, existing: otherRunning, now });
    if (clash.incomingWon) also.push(clash.loser);
    else {
      row = clash.loser;
      notes.push("ended_by_newer_timer");
    }
  }
  return { kind: "write", row, also, notes, rewritten: notes.length > 0 };
}

/** The status a decision is reported with. */
export function pushStatus(decision: PushDecision): "accepted" | "rewritten" | "rejected" {
  switch (decision.kind) {
    case "reject":
      return "rejected";
    case "keep":
      return "rewritten";
    case "noop":
      return "accepted";
    case "write":
      return decision.rewritten ? "rewritten" : "accepted";
  }
}
