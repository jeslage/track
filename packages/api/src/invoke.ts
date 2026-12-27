import { TrackError } from "@track/core";
import { type ApiEnvelope, ApiError } from "@track/shared/api-error";
import type { Ctx } from "./context";
import { type MethodName, methods } from "./methods";

/** Whether a method changes data (see `command` in methods.ts). */
export const isWrite = (name: MethodName): boolean => (methods[name] as { write?: boolean }).write === true;

export const isMethod = (name: string): name is MethodName => Object.hasOwn(methods, name);

/**
 * Validates the raw input of one method with its schema and runs it. A bad input or a broken rule (`TrackError`) is a
 * result with `ok: false`; anything else is a bug and is thrown.
 */
export async function invoke(name: MethodName, raw: unknown, ctx: Ctx): Promise<ApiEnvelope> {
  const method = methods[name] as { input: import("zod").ZodType; run: (input: unknown, ctx: Ctx) => unknown };
  const parsed = method.input.safeParse(raw ?? undefined);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".");
      if (!(key in fieldErrors)) fieldErrors[key] = issue.message;
    }
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input.", fieldErrors };
  }
  try {
    return { ok: true, data: (await method.run(parsed.data, ctx)) ?? null };
  } catch (e) {
    if (e instanceof TrackError) return { ok: false, message: e.message, code: e.code, params: e.params };
    throw e;
  }
}

/** Unwraps an envelope the way the transports do: the data, or a thrown `ApiError`. */
export function unwrap<T>(envelope: ApiEnvelope<T>): T {
  if (envelope.ok) return envelope.data;
  throw new ApiError(envelope);
}
