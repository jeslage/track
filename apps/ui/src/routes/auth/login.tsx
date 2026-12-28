import { Link, useSearch } from "@tanstack/react-router";
import { signIn, signUp } from "@track/shared/auth-client";
import { safeNext } from "@track/shared/next-path";
import { type SetupForm, type SignInForm, setupForm, signInForm } from "@track/shared/schemas";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useSession } from "@/lib/session";
import { useZodResolver } from "@/lib/use-zod-resolver";
import { useWebConfig, type WebConfig } from "@/lib/web-config";
import { AuthCard, AuthPage, goTo } from "./auth-card";

/** `/login`: sign in, or on the very first visit make the owner account. Signed in already: straight on. */
export function LoginPage() {
  const t = useTranslations("auth");
  const next = safeNext((useSearch({ strict: false }) as { next?: string }).next);
  const session = useSession();
  const config = useWebConfig();
  useEffect(() => {
    if (session.data) goTo(next);
  }, [session.data, next]);
  if (session.isPending || session.data || !config.data) return null;
  return (
    <AuthPage title={t("login.metaTitle")}>
      <LoginForm config={config.data} next={next} />
    </AuthPage>
  );
}

function LoginForm({ config, next }: { config: WebConfig; next: string }) {
  const t = useTranslations("auth");
  const setup = config.mode === "setup";
  const [error, setError] = useState<string | null>(null);
  const form = useForm<SetupForm>({
    resolver: useZodResolver(setup ? setupForm : signInForm),
    defaultValues: { name: "", email: "", password: "", setupCode: "" },
  });

  async function submit(values: SetupForm | SignInForm) {
    setError(null);
    const code = (values as SetupForm).setupCode?.trim();
    if (setup && config.needsSetupCode && !code) return setError(t("login.setupCodeRequired"));
    const result = setup
      ? await signUp((values as SetupForm).name, values.email, values.password, code)
      : await signIn(values.email, values.password);
    if (!result.ok) return setError(result.error);
    goTo(next);
  }

  return (
    <AuthCard
      brand={t("brand")}
      title={setup ? t("login.createTitle") : t("login.signInTitle")}
      description={setup ? t("login.createDescription") : t("login.signInDescription")}
    >
      <form onSubmit={form.handleSubmit(submit)} noValidate>
        <FieldGroup>
          {setup && (
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="login-name">{t("name")}</FieldLabel>
                  <Input id="login-name" autoComplete="name" aria-invalid={fieldState.invalid} {...field} />
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />
          )}
          <Controller
            control={form.control}
            name="email"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="login-email">{t("email")}</FieldLabel>
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="username"
                  aria-invalid={fieldState.invalid}
                  {...field}
                />
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />
          <Controller
            control={form.control}
            name="password"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="login-password">{t("password")}</FieldLabel>
                <Input
                  id="login-password"
                  type="password"
                  autoComplete={setup ? "new-password" : "current-password"}
                  aria-invalid={fieldState.invalid}
                  {...field}
                />
                {setup && !fieldState.invalid && <FieldDescription>{t("atLeast8")}</FieldDescription>}
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                {!setup && config.canReset && (
                  <Link to="/forgot-password" className="text-muted-foreground text-sm underline underline-offset-4">
                    {t("login.forgot")}
                  </Link>
                )}
              </Field>
            )}
          />
          {setup && config.needsSetupCode && (
            <Controller
              control={form.control}
              name="setupCode"
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="login-setup-code">{t("login.setupCode")}</FieldLabel>
                  <Input id="login-setup-code" autoComplete="off" {...field} />
                  <FieldDescription>{t("login.setupCodeHelp")}</FieldDescription>
                </Field>
              )}
            />
          )}
          {error && <FieldError>{error}</FieldError>}
          <Button type="submit" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? t("oneMoment") : setup ? t("login.createButton") : t("login.signInButton")}
          </Button>
        </FieldGroup>
      </form>
    </AuthCard>
  );
}
