/**
 * Polls `read()` and notifies subscribers when its value changes. The timer only runs while
 * there is at least one subscriber. Pure (no db, no `server-only`) so it can be tested.
 */
export function createWatcher(read: () => number, intervalMs = 300) {
  const subscribers = new Set<() => void>();
  let timer: ReturnType<typeof setInterval> | undefined;
  let last: number | undefined;

  function poll() {
    let value: number;
    try {
      value = read();
    } catch {
      return; // db missing or locked: try again next tick
    }
    const changed = last !== undefined && value !== last;
    last = value;
    if (changed) for (const cb of [...subscribers]) cb();
  }

  return {
    subscribe(cb: () => void) {
      subscribers.add(cb);
      if (!timer) {
        last = undefined;
        poll(); // establish the baseline now so a change right after subscribing is not missed
        timer = setInterval(poll, intervalMs);
      }
      return () => {
        subscribers.delete(cb);
        if (subscribers.size === 0 && timer) {
          clearInterval(timer);
          timer = undefined;
        }
      };
    },
    /** Tells subscribers now. For writes made by this very process, which its own `data_version` never reflects. */
    notify() {
      for (const cb of [...subscribers]) cb();
    },
    /** Number of active subscribers (for tests). */
    get size() {
      return subscribers.size;
    },
    get running() {
      return timer !== undefined;
    },
  };
}
