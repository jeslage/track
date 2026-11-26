import {
  type Change,
  type EntryRow,
  MAX_PUSH_ROWS,
  type ProjectRow,
  type PushResult,
  type RejectReason,
} from "./protocol";
import { isRunning, resolveRunning } from "./running";

/** A local row the server hasn't numbered is one it hasn't seen (or that changed since): it needs pushing. */
export const isDirty = (row: { serverSeq: number | null }) => row.serverSeq === null;

/**
 * What to push: the dirty entries, in their order, in batches. An entry on a project the server doesn't have yet
 * (never synced, or unknown) is held back and reported, instead of being sent to fail.
 */
export function planPush(
  input: { entries: EntryRow[]; projects: Pick<ProjectRow, "id" | "serverSeq">[] },
  options: { batchSize?: number } = {},
) {
  const size = options.batchSize ?? MAX_PUSH_ROWS;
  const synced = new Set(input.projects.filter((p) => !isDirty(p)).map((p) => p.id));
  const batches: EntryRow[][] = [];
  const blocked: { id: string; reason: "project_not_synced" }[] = [];
  let batch: EntryRow[] = [];
  for (const entry of input.entries.filter(isDirty)) {
    if (!synced.has(entry.projectId)) {
      blocked.push({ id: entry.id, reason: "project_not_synced" });
      continue;
    }
    batch.push(entry);
    if (batch.length === size) {
      batches.push(batch);
      batch = [];
    }
  }
  if (batch.length) batches.push(batch);
  return { batches, blocked };
}

export type ApplyPushResult =
  | { action: "write"; row: EntryRow }
  /** Edited again while the push was in flight: leave the local row, it is pushed next time. */
  | { action: "keep_dirty" }
  | { action: "rejected"; reason: RejectReason };

/** What to do with the server's answer for one pushed entry (`sent` is what was sent, `local` what is stored now). */
export function applyPushResult(input: {
  local: Pick<EntryRow, "updatedAt"> | undefined;
  sent: Pick<EntryRow, "updatedAt">;
  result: PushResult;
}): ApplyPushResult {
  const { local, sent, result } = input;
  if (result.status === "rejected") return { action: "rejected", reason: result.reason };
  if (local && local.updatedAt !== sent.updatedAt) return { action: "keep_dirty" };
  return { action: "write", row: result.row };
}

export type ApplyPull =
  | { action: "skip" }
  /** Write `change`, and also the `extra` local rows (dirty: they are pushed next). */
  | { action: "write"; change: Change; extra: EntryRow[] };

/**
 * What to do with one pulled row, given the local row with that id (if any).
 * - Already have that version or a newer one: skip, so replays and reordering are harmless.
 * - Clients and projects: the server is the authority and always wins.
 * - Entries: a dirty local entry (unpushed edit) is kept if it is newer, since it is pushed next; otherwise the
 *   server's row wins.
 * - A pulled running timer clashing with a different local one is settled like the server would: the later start
 *   wins, the other ends there, and whatever changed locally is marked dirty to be pushed.
 */
export function applyPull(input: {
  local: { serverSeq: number | null; updatedAt: string } | undefined;
  remote: Change;
  localRunning?: EntryRow;
  now: string;
}): ApplyPull {
  const { local, remote, localRunning, now } = input;
  const remoteSeq = remote.row.serverSeq;

  if (local) {
    const clean = !isDirty(local);
    if (clean && (remoteSeq === null || remoteSeq <= (local.serverSeq as number))) return { action: "skip" };
    if (!clean && remote.table === "entry" && Date.parse(local.updatedAt) >= Date.parse(remote.row.updatedAt))
      return { action: "skip" };
  }

  if (remote.table === "entry" && isRunning(remote.row) && localRunning && localRunning.id !== remote.row.id) {
    const clash = resolveRunning({ incoming: remote.row, existing: localRunning, now });
    if (clash.incomingWon) return { action: "write", change: remote, extra: [{ ...clash.loser, serverSeq: null }] };
    const ended = { ...clash.loser, serverSeq: null };
    return { action: "write", change: { table: "entry", row: ended }, extra: [] };
  }
  return { action: "write", change: remote, extra: [] };
}
