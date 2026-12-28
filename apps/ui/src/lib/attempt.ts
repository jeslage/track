import { ApiError } from "@track/shared/api-error";
import { useTranslations } from "use-intl";
import { errorText } from "./error-text";

export type Attempt<T> = { ok: true; data: T } | { ok: false; error: string };

/**
 * Runs an API call and answers with a result instead of throwing, the way forms and menus want it: the error is already
 * worded in the person's language (a rule by its code, anything else as the English message).
 */
export function useAttempt() {
  const te = useTranslations("errors");
  return async <T>(call: () => Promise<T>): Promise<Attempt<T>> => {
    try {
      return { ok: true, data: await call() };
    } catch (e) {
      return { ok: false, error: e instanceof ApiError ? errorText(te, e) : String(e) };
    }
  };
}
