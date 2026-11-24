import "server-only";
import "@/lib/db";
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { type ActionResult, toResult } from "@/lib/action-result";

/**
 * Body of every server action: validate with the shared zod schema, run the core mutation, and refresh all pages.
 * The dashboard's own connection never sees its own writes through `data_version`, so the SSE sync does not
 * cover the tab that made the change; `revalidatePath` does (and refreshes the status bar in the layout).
 */
export async function runAction<S extends z.ZodType, T>(
  schema: S,
  input: unknown,
  fn: (value: z.output<S>) => T | Promise<T>,
): Promise<ActionResult<T>> {
  const result = await toResult(schema, input, fn);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
