import type { ApiFailure } from "@track/shared/api-error";
import { validationText } from "@track/shared/validation";

type Translate = {
  (key: string, values?: Record<string, string | number>): string;
  has(key: string): boolean;
};

/**
 * A failed call as text in the person's language: the `errors` message of its code, filled with its params. A call with
 * no code, or a code nobody has translated, keeps the English message, so nothing is ever blank. A `permission` param
 * (a permission id) also gives the `action` the message names, e.g. "create projects".
 */
export function errorText(t: Translate, e: ApiFailure): string {
  if (!e.code || !t.has(e.code)) return e.message;
  const values: Record<string, string | number> = { ...e.params };
  const permission = values.permission;
  if (typeof permission === "string" && t.has(`permissions.${permission}`))
    values.action = t(`permissions.${permission}`);
  return t(e.code, values);
}

/** Field problems of an invalid input, their message keys turned into text. */
export function fieldErrorText(
  t: (key: string, values?: Record<string, string | number>) => string,
  fieldErrors: Record<string, string>,
): Record<string, string> {
  return Object.fromEntries(Object.entries(fieldErrors).map(([k, v]) => [k, validationText(t, v)]));
}
