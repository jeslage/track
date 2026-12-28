import type { OnChangeFn, VisibilityState } from "@tanstack/react-table";
import { useCallback, useState } from "react";

const key = (tableId: string) => `track-cols-${tableId}`;

/** What was saved for a table; bad or missing data means "defaults". */
function read(tableId: string): VisibilityState {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key(tableId)) ?? "null");
    if (!parsed || typeof parsed !== "object") return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, v]) => typeof v === "boolean"));
  } catch {
    return {};
  }
}

/** Column visibility per table, kept in localStorage (the page is client-rendered, so it is known on the first paint). */
export function useColumnVisibility(tableId: string) {
  const [visibility, setState] = useState<VisibilityState>(() => read(tableId));

  const setVisibility: OnChangeFn<VisibilityState> = useCallback(
    (updater) => {
      setState((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        try {
          localStorage.setItem(key(tableId), JSON.stringify(next));
        } catch {}
        return next;
      });
    },
    [tableId],
  );

  return [visibility, setVisibility] as const;
}
