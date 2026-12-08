import { TrackError } from "@track/core";
import type { z } from "zod";

// Pure (no db, no `server-only`): the result shape shared by server actions and the forms that call them.

export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

/**
 * Parses `input` with `schema`, then runs `fn` with the result. Invalid input gives per-field messages
 * (the form shows them like its client-side errors); a broken core rule (`TrackError`) gives its message.
 * Anything else is a bug and is thrown.
 */
export async function toResult<S extends z.ZodType, T>(
  schema: S,
  input: unknown,
  fn: (value: z.output<S>) => T | Promise<T>,
  /** Turns a schema's message key into text in the person's language (see `lib/validation.ts`). */
  text: (message: string) => string = (m) => m,
  /** Turns a broken core rule into text in the person's language (see `lib/error-text.ts`); default: its English message. */
  explain: (e: TrackError) => string = (e) => e.message,
): Promise<ActionResult<T>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".");
      if (!(key in fieldErrors)) fieldErrors[key] = text(issue.message);
    }
    return { ok: false, error: text(parsed.error.issues[0]?.message ?? "Invalid input."), fieldErrors };
  }
  try {
    return { ok: true, data: await fn(parsed.data) };
  } catch (e) {
    if (e instanceof TrackError) return { ok: false, error: explain(e) };
    throw e;
  }
}
