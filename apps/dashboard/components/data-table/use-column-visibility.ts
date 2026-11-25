"use client";

import type { OnChangeFn, VisibilityState } from "@tanstack/react-table";
import { useCallback, useState } from "react";

/** Same name as `columnsCookie` in `lib/column-visibility.ts` (that file is server-only, so it's repeated here). */
const cookieName = (tableId: string) => `track-cols-${tableId}`;

/**
 * Column visibility per table. It's stored in a cookie so the server can render the right columns on the first paint
 * (`initial` comes from `readColumnVisibility`); a cookie that can't be written just means it isn't remembered.
 */
export function useColumnVisibility(tableId: string, initial: VisibilityState = {}) {
  const [visibility, setState] = useState<VisibilityState>(initial);

  const setVisibility: OnChangeFn<VisibilityState> = useCallback(
    (updater) => {
      setState((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        try {
          // biome-ignore lint/suspicious/noDocumentCookie: a plain cookie so the server can read it on the next request
          document.cookie = `${cookieName(tableId)}=${encodeURIComponent(JSON.stringify(next))}; path=/; max-age=31536000; samesite=lax`;
        } catch {}
        return next;
      });
    },
    [tableId],
  );

  return [visibility, setVisibility] as const;
}
