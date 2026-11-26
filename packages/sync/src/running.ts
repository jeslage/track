import type { EntryRow } from "./protocol";

/** A timer that is running: not stopped, not deleted. */
export const isRunning = (e: Pick<EntryRow, "endedAt" | "deletedAt">) => e.endedAt === null && e.deletedAt === null;

/**
 * Two running timers of one user can't both stand. The one that started later wins; the other ends at the later
 * one's start (never before its own). A tie goes to the existing timer. `now` stamps the loser's change.
 */
export function resolveRunning(input: { incoming: EntryRow; existing: EntryRow; now: string }) {
  const { incoming, existing, now } = input;
  const incomingWon = Date.parse(incoming.startedAt) > Date.parse(existing.startedAt);
  const [winner, loser] = incomingWon ? [incoming, existing] : [existing, incoming];
  return { incomingWon, winner, loser: { ...loser, endedAt: winner.startedAt, updatedAt: now } };
}
