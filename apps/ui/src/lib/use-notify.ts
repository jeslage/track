import { useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@track/shared/api-error";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { errorText } from "./error-text";

/** Toasts a failed call in the person's language (rules by their code, anything else as the English message). */
export function useErrorToast() {
  const te = useTranslations("errors");
  return (e: unknown) => toast.error(e instanceof ApiError ? errorText(te, e) : String(e));
}

/** After a write: everything on screen may have changed. */
export function useRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries();
}
