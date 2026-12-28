/**
 * Keeps asking whether the person who opened a long-lived stream is still allowed to hold it open, and ends it when
 * not (signed out, login revoked, removed from the organization). Without it a stream outlives its login, because
 * the session is only checked when the stream opens. A failing check counts as "no": a stream that can't be vouched
 * for is closed, and the browser reconnects through the normal sign-in check.
 * Returns the function that stops the timer.
 */
export function guardStream(check: () => Promise<boolean>, onEnd: () => void, everyMs: number): () => void {
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return; // a slow check doesn't pile up
    busy = true;
    const ok = await check().catch(() => false);
    busy = false;
    if (!ok) {
      clearInterval(timer);
      onEnd();
    }
  }, everyMs);
  return () => clearInterval(timer);
}
