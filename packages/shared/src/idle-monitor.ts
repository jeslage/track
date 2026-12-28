// Notices when someone leaves the keyboard for a while with a timer running, and answers once they are back. Pure: the
// caller feeds it the seconds since the last keyboard or mouse event (a poll every few seconds) and tells it when the
// computer goes to sleep. Nothing here reads the system. (The menu bar app has the same rules in Swift.)

export type IdleTimer = { startedAt: Date; forgotten: boolean };

export type IdlePrompt = {
  /** The last input before the break: where the idle time starts. */
  awaySince: Date;
  /** The first input after it. */
  returnedAt: Date;
  /** The timer that was running (its start identifies it), so a stale prompt can be dropped. */
  timerStartedAt: Date;
};

export const DEFAULT_IDLE_MINUTES = 10;

/** `$TRACK_IDLE_MINUTES` in seconds: default 10 minutes, `0` turns it off, junk means the default. */
export function idleThreshold(value: string | undefined): number {
  const text = value?.trim();
  const minutes = text ? Number(text) : Number.NaN;
  return (Number.isFinite(minutes) && minutes >= 0 ? minutes : DEFAULT_IDLE_MINUTES) * 60;
}

export class IdleMonitor {
  /** Set while the person is away: the time of their last input. */
  awaySince: Date | null = null;

  /** `threshold` in seconds; zero or less turns idle detection off. */
  constructor(readonly threshold: number) {}

  /** The computer is going to sleep: if nobody is marked away yet, the break starts at the last input. */
  noteSleep(now: Date, idleSeconds: number) {
    if (this.threshold <= 0 || this.awaySince) return;
    this.awaySince = new Date(now.getTime() - Math.max(0, idleSeconds) * 1000);
  }

  /** Call on every poll. Returns a prompt once, on the first poll after a long enough break during this timer. */
  observe(now: Date, idleSeconds: number, running: IdleTimer | null): IdlePrompt | null {
    if (this.threshold <= 0 || !running || running.forgotten) {
      // Nothing to ask about (no timer, or the forgotten-timer question already covers it).
      this.awaySince = null;
      return null;
    }
    if (idleSeconds >= this.threshold) {
      this.awaySince ??= new Date(now.getTime() - idleSeconds * 1000);
      return null;
    }
    const away = this.awaySince;
    if (!away) return null;
    this.awaySince = null;
    const returnedAt = new Date(now.getTime() - Math.max(0, idleSeconds) * 1000);
    // A timer started during the break has no idle time in it; short breaks aren't asked about.
    if (running.startedAt >= away || (returnedAt.getTime() - away.getTime()) / 1000 < this.threshold) return null;
    return { awaySince: away, returnedAt, timerStartedAt: running.startedAt };
  }
}

/** Decides when to nudge about a forgotten timer: once per timer (identified by its start). */
export class ForgottenReminder {
  lastNotified: string | null = null;
  shouldRemind(running: { startedAt: string; forgotten: boolean } | null): boolean {
    if (!running?.forgotten || running.startedAt === this.lastNotified) return false;
    this.lastNotified = running.startedAt;
    return true;
  }
}
