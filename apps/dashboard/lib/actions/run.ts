import "server-only";
import "@/lib/db";
import type { Actor, Zone } from "@track/core";
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { type ActionResult, toResult } from "@/lib/action-result";
import { currentSession } from "@/lib/session";

/**
 * Body of every server action: check who is asking, validate with the shared zod schema, run the core mutation as
 * that actor (and in their zone, which is how a typed time becomes an instant), and refresh all pages. Without a session nothing runs. The actor goes on to every core mutation, which
 * checks its permission (`assertCan`); with accounts on, forgetting it throws instead of running with full rights.
 * The dashboard's own connection never sees its own writes through `data_version`, so the SSE sync does not cover the
 * tab that made the change; `revalidatePath` does (and refreshes the status bar in the layout).
 */
export async function runAction<S extends z.ZodType, T>(
  schema: S,
  input: unknown,
  fn: (value: z.output<S>, actor: Actor, zone: Zone) => T | Promise<T>,
): Promise<ActionResult<T>> {
  const session = await currentSession();
  if (!session) return { ok: false, error: "Please sign in." };
  const result = await toResult(schema, input, (value) => fn(value, session.actor, session.zone));
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
