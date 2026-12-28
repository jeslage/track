import { Link } from "@tanstack/react-router";
import { requestPasswordReset } from "@track/shared/auth-client";
import { type ForgotForm, forgotForm } from "@track/shared/schemas";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useSession } from "@/lib/session";
import { useZodResolver } from "@/lib/use-zod-resolver";
import { useWebConfig } from "@/lib/web-config";
import { AuthCard, AuthPage, goTo } from "./auth-card";

/** `/forgot-password`: asks for a reset link. Only where the server can send mail; otherwise there is nothing to ask for. */
export function ForgotPasswordPage() {
  const t = useTranslations("auth");
  const session = useSession();
  const config = useWebConfig();
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string>();
  const form = useForm<ForgotForm>({ resolver: useZodResolver(forgotForm), defaultValues: { email: "" } });
  useEffect(() => {
    if (session.data) goTo("/");
    else if (config.data && !config.data.canReset) goTo("/login");
  }, [session.data, config.data]);
  if (session.isPending || session.data || !config.data?.canReset) return null;

  async function submit(values: ForgotForm) {
    setError(null);
    const result = await requestPasswordReset(values.email);
    // Only a problem with the request itself (busy, unreachable) is shown, never "no such account".
    if (!result.ok) return setError(result.error);
    setSent(values.email);
  }

  return (
    <AuthPage title={t("forgot.metaTitle")}>
      <AuthCard
        brand={t("brand")}
        title={t("forgot.title")}
        description={sent ? t("forgot.sent", { email: sent }) : t("forgot.prompt")}
      >
        {sent ? (
          <Link to="/login" className="text-sm underline underline-offset-4">
            {t("backToSignIn")}
          </Link>
        ) : (
          <form onSubmit={form.handleSubmit(submit)} noValidate>
            <FieldGroup>
              <Controller
                control={form.control}
                name="email"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="forgot-email">{t("email")}</FieldLabel>
                    <Input
                      id="forgot-email"
                      type="email"
                      autoComplete="username"
                      aria-invalid={fieldState.invalid}
                      {...field}
                    />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              {error && <FieldError>{error}</FieldError>}
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? t("oneMoment") : t("forgot.button")}
              </Button>
              <Link to="/login" className="text-center text-muted-foreground text-sm underline underline-offset-4">
                {t("backToSignIn")}
              </Link>
            </FieldGroup>
          </form>
        )}
      </AuthCard>
    </AuthPage>
  );
}
