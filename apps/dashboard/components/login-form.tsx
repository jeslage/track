"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { signIn, signUp } from "@/lib/auth-client";
import { type SetupForm, type SignInForm, setupForm, signInForm } from "@/lib/schemas";

/**
 * The login page's form. `setup` is the very first visit: it makes the owner account (nobody else can register
 * afterwards); otherwise it signs in. Both go back to `next` on success.
 */
export function LoginForm({
  mode,
  next,
  needsSetupCode = false,
  canReset = false,
}: {
  mode: "signin" | "setup";
  next: string;
  /** The server wants the code from its log before it makes the first account. */
  needsSetupCode?: boolean;
  /** The server can mail a reset link: show "Forgot password?". */
  canReset?: boolean;
}) {
  const t = useTranslations("auth");
  const router = useRouter();
  const setup = mode === "setup";
  const [error, setError] = useState<string | null>(null);
  const form = useForm<SetupForm>({
    resolver: zodResolver(setup ? setupForm : signInForm) as never,
    defaultValues: { name: "", email: "", password: "", setupCode: "" },
  });

  async function submit(values: SetupForm | SignInForm) {
    setError(null);
    const code = (values as SetupForm).setupCode?.trim();
    if (setup && needsSetupCode && !code) return setError(t("login.setupCodeRequired"));
    const result = setup
      ? await signUp((values as SetupForm).name, values.email, values.password, code)
      : await signIn(values.email, values.password);
    if (!result.ok) return setError(result.error);
    router.replace(next);
    router.refresh();
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <div className="mb-2 flex items-center gap-2 font-bold text-lg">
          <Logo className="size-5 shrink-0 text-primary" />
          {t("brand")}
        </div>
        <CardTitle>{setup ? t("login.createTitle") : t("login.signInTitle")}</CardTitle>
        <CardDescription>{setup ? t("login.createDescription") : t("login.signInDescription")}</CardDescription>
      </CardHeader>
      <CardContent>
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
                  {!setup && canReset && (
                    <Link
                      href="/forgot-password"
                      className="text-muted-foreground text-sm underline underline-offset-4"
                    >
                      {t("login.forgot")}
                    </Link>
                  )}
                </Field>
              )}
            />
            {setup && needsSetupCode && (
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
      </CardContent>
    </Card>
  );
}
