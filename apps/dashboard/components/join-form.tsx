"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ROLE_LABELS, type Role } from "@track/core/pure";
import { useRouter } from "next/navigation";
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
          track
        </div>
        <CardTitle>Join the team</CardTitle>
        <CardDescription>
          You were invited as {ROLE_LABELS[role].toLowerCase()}. Choose a name and a password for {email}.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit(submit)} noValidate>
          <FieldGroup>
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="join-name">Name</FieldLabel>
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
                  <FieldLabel htmlFor="join-password">Password</FieldLabel>
                  <Input
                    id="join-password"
                    type="password"
                    autoComplete="new-password"
                    aria-invalid={fieldState.invalid}
                    {...field}
                  />
                  {!fieldState.invalid && (
                    <FieldDescription>At least 8 characters. There is no reset: keep it.</FieldDescription>
                  )}
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />
            {error && <FieldError>{error}</FieldError>}
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? "One moment…" : "Create my account"}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
