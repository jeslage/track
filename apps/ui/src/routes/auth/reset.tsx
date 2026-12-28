import { Link } from "@tanstack/react-router";
import { resetPassword } from "@track/shared/auth-client";
import { type TokenMemo, takeResetToken } from "@track/shared/reset-token";
import { type ResetPasswordForm, resetPasswordForm } from "@track/shared/schemas";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useZodResolver } from "@/lib/use-zod-resolver";
import { useWebConfig } from "@/lib/web-config";
import { AuthCard, AuthPage } from "./auth-card";

type Stage = "reading" | "form" | "invalid" | "done";

/**
 * `/reset-password`: where the mailed link lands. The one-time token arrives in the address (`?token=`); it is taken out
 * of the address bar at once, so it doesn't stay in the history, and kept in memory only (the server also sends no
 * referrer). Works whether or not this server sends mail: an operator can hand someone a link.
 */
export function ResetPasswordPage() {
  const t = useTranslations("auth");
  const config = useWebConfig();
  const [stage, setStage] = useState<Stage>("reading");
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const form = useForm<ResetPasswordForm>({
    resolver: useZodResolver(resetPasswordForm),
    defaultValues: { password: "", confirm: "" },
  });

  const memo = useRef<TokenMemo>({ done: false, token: null });
  useEffect(() => {
    // Strict mode runs this twice in development: the first run takes the token out of the address bar, so the second
    // must use what the first one found.
    const found = takeResetToken(window.location.search, memo.current);
    window.history.replaceState(null, "", window.location.pathname);
    if (found) {
      setToken(found);
      setStage("form");
    } else setStage("invalid");
  }, []);

  async function submit(values: ResetPasswordForm) {
    setError(null);
    const result = await resetPassword(token, values.password);
    if (!result.ok) {
      // A used or expired token is the link's problem, anything else (a short password the server refused) is the form's.
      if (/token/i.test(result.error)) return setStage("invalid");
      return setError(result.error);
    }
    setToken("");
    setStage("done");
  }

  const title =
    stage === "done" ? t("reset.titleDone") : stage === "invalid" ? t("reset.titleInvalid") : t("reset.titleForm");
  const description =
    stage === "done" ? t("reset.descDone") : stage === "invalid" ? t("reset.descInvalid") : t("reset.descForm");
  return (
    <AuthPage title={t("reset.metaTitle")}>
      <AuthCard brand={t("brand")} title={title} description={stage === "reading" ? undefined : description}>
        {stage === "done" && (
          <Link to="/login" className="text-sm underline underline-offset-4">
            {t("reset.goToSignIn")}
          </Link>
        )}
        {stage === "invalid" &&
          (config.data?.canReset ? (
            <Link to="/forgot-password" className="text-sm underline underline-offset-4">
              {t("reset.askNew")}
            </Link>
          ) : (
            <p className="text-muted-foreground text-sm">{t("reset.askOperator")}</p>
          ))}
        {stage === "form" && (
          <form onSubmit={form.handleSubmit(submit)} noValidate>
            <FieldGroup>
              <Controller
                control={form.control}
                name="password"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="reset-password">{t("reset.newPassword")}</FieldLabel>
                    <Input
                      id="reset-password"
                      type="password"
                      autoComplete="new-password"
                      aria-invalid={fieldState.invalid}
                      {...field}
                    />
                    {!fieldState.invalid && <FieldDescription>{t("atLeast8")}</FieldDescription>}
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="confirm"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="reset-confirm">{t("reset.repeat")}</FieldLabel>
                    <Input
                      id="reset-confirm"
                      type="password"
                      autoComplete="new-password"
                      aria-invalid={fieldState.invalid}
                      {...field}
                    />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              {error && <FieldError>{error}</FieldError>}
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? t("oneMoment") : t("reset.button")}
              </Button>
            </FieldGroup>
          </form>
        )}
      </AuthCard>
    </AuthPage>
  );
}
