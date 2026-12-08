import type { TrackError } from "@track/core";
import type { Translate } from "@/lib/messages";

/**
 * A broken core rule as text in the person's language: the `errors` message of its code, filled with its params. A rule
 * with no code, or a code nobody has translated yet, keeps core's English message, so nothing is ever blank.
 * A `permission` param (a permission id) also gives the `action` the message names, e.g. "create projects".
 */
export function errorText(t: Translate, e: TrackError): string {
  if (!e.code || !t.has(e.code)) return e.message;
  const values: Record<string, string | number> = { ...e.params };
  const permission = values.permission;
  if (typeof permission === "string" && t.has(`permissions.${permission}`))
    values.action = t(`permissions.${permission}`);
  return t(e.code, values);
}
