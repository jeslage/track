"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Keeps server data fresh: refreshes right away when the server reports a database change
 * (`/api/events`, e.g. after a CLI command) and, as a fallback, every `seconds`.
 */
export function AutoRefresh({ seconds = 30 }: { seconds?: number }) {
  const router = useRouter();

  useEffect(() => {
    let pending = false;
    let last = 0;
    let timeout: ReturnType<typeof setTimeout> | undefined;

    const refresh = () => {
      if (document.hidden) {
        pending = true; // catch up when the tab becomes visible again
        return;
      }
      pending = false;
      last = Date.now();
      router.refresh();
    };
    // At most one refresh per 300 ms; later events within the window collapse into one.
    const throttled = () => {
      const wait = last + 300 - Date.now();
      if (wait <= 0) return refresh();
      timeout ??= setTimeout(() => {
        timeout = undefined;
        refresh();
      }, wait);
    };
    const onVisible = () => {
      if (!document.hidden && pending) refresh();
    };

    const source = new EventSource("/api/events");
    source.addEventListener("change", throttled);
    document.addEventListener("visibilitychange", onVisible);
    const id = setInterval(refresh, seconds * 1000);

    return () => {
      source.close();
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(id);
      if (timeout) clearTimeout(timeout);
    };
  }, [router, seconds]);

  return null;
}
