import "server-only";
import "@/lib/db";
import type { Actor, Zone } from "@track/core";
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { type ActionResult, toResult } from "@/lib/action-result";
import { errorText } from "@/lib/error-text";
import { intlTag } from "@/lib/locales";
import { type Translate, translatorFor } from "@/lib/messages";
import { currentSession } from "@/lib/session";
import { validationText } from "@/lib/validation";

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
  fn: (
    value: z.output<S>,
    actor: Actor,
    zone: Zone,
    t: Translate,
    tr: (namespace: string) => Translate,
    tag: string,
  ) => T | Promise<T>,
): Promise<ActionResult<T>> {
  const session = await currentSession();
  // Messages are written in the person's language; `t` reads the `actions` namespace, e.g. `t("timer.tracking", { project })`.
  const tr = await translatorFor(session?.locale ?? "en");
  if (!session) return { ok: false, error: tr("actions")("signIn") };
  const t = tr("actions");
  const tv = tr("validation");
  const te = tr("errors");
  const result = await toResult(
    schema,
    input,
    (value) => fn(value, session.actor, session.zone, t, tr, intlTag(session.locale)),
    (message) => validationText(tv, message),
    (e) => errorText(te, e),
  );
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
