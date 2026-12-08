"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { requestPasswordReset } from "@/lib/auth-client";
import { type ForgotForm, forgotForm } from "@/lib/schemas";

/** Asks for a reset link. It says the same thing whether or not the address has an account. */
export function ForgotPasswordCard() {
  const t = useTranslations("auth");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string>();
  const form = useForm<ForgotForm>({ resolver: zodResolver(forgotForm) as never, defaultValues: { email: "" } });

  async function submit(values: ForgotForm) {
    setError(null);
    const result = await requestPasswordReset(values.email);
    // Only a problem with the request itself (the server is busy, unreachable) is shown, never "no such account".
    if (!result.ok) return setError(result.error);
    setSent(values.email);
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <div className="mb-2 flex items-center gap-2 font-bold text-lg">
          <Logo className="size-5 shrink-0 text-primary" />
          {t("brand")}
        </div>
        <CardTitle>{t("forgot.title")}</CardTitle>
        <CardDescription>{sent ? t("forgot.sent", { email: sent }) : t("forgot.prompt")}</CardDescription>
      </CardHeader>
      <CardContent>
        {sent ? (
          <Link href="/login" className="text-sm underline underline-offset-4">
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
              <Link href="/login" className="text-center text-muted-foreground text-sm underline underline-offset-4">
                {t("backToSignIn")}
              </Link>
            </FieldGroup>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
