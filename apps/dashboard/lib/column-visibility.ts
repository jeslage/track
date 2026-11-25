import "server-only";
import type { VisibilityState } from "@tanstack/react-table";
import { cookies } from "next/headers";

/** Cookie holding a table's hidden columns (written by `use-column-visibility.ts`). */
export const columnsCookie = (tableId: string) => `track-cols-${tableId}`;

/**
 * The saved column visibility of a table, read on the server so the first paint already has the right columns
 * (localStorage is only known after hydration and flashed every column). Bad or missing cookies mean "defaults".
 */
export async function readColumnVisibility(tableId: string): Promise<VisibilityState> {
  const raw = (await cookies()).get(columnsCookie(tableId))?.value;
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, v]) => typeof v === "boolean"));
  } catch {
    return {};
  }
}
