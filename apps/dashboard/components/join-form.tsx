"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { Role } from "@track/core/pure";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { signUpInvited } from "@/lib/auth-client";
import { type JoinForm, joinForm } from "@/lib/schemas";

/** The page behind an invitation link: pick a name and a password, and you are in. The email is the invited one. */
export function JoinFormCard({ invitationId, email, role }: { invitationId: string; email: string; role: Role }) {
  const t = useTranslations("auth");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<JoinForm>({
    resolver: zodResolver(joinForm) as never,
    defaultValues: { name: "", password: "" },
  });

  async function submit(values: JoinForm) {
    setError(null);
    const result = await signUpInvited(values.name, email, values.password, invitationId);
    if (!result.ok) return setError(result.error);
    router.replace("/");
    router.refresh();
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <div className="mb-2 flex items-center gap-2 font-bold text-lg">
          <Logo className="size-5 shrink-0 text-primary" />
          {t("brand")}
        </div>
        <CardTitle>{t("join.title")}</CardTitle>
        <CardDescription>{t("join.description", { role: t(`join.roles.${role}`), email })}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit(submit)} noValidate>
          <FieldGroup>
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="join-name">{t("name")}</FieldLabel>
                  <Input id="join-name" autoComplete="name" aria-invalid={fieldState.invalid} {...field} />
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />
            <Controller
              control={form.control}
              name="password"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="join-password">{t("password")}</FieldLabel>
                  <Input
                    id="join-password"
                    type="password"
                    autoComplete="new-password"
                    aria-invalid={fieldState.invalid}
                    {...field}
                  />
                  {!fieldState.invalid && <FieldDescription>{t("join.passwordHelp")}</FieldDescription>}
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />
            {error && <FieldError>{error}</FieldError>}
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? t("oneMoment") : t("join.button")}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
