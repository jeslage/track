"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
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
          track
        </div>
        <CardTitle>Forgot your password?</CardTitle>
        <CardDescription>
          {sent
            ? `If there is an account for ${sent}, we sent it a link to choose a new password. It works for an hour.`
            : "Enter your email and we'll send you a link to choose a new one."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {sent ? (
          <Link href="/login" className="text-sm underline underline-offset-4">
            Back to sign in
          </Link>
        ) : (
          <form onSubmit={form.handleSubmit(submit)} noValidate>
            <FieldGroup>
              <Controller
                control={form.control}
                name="email"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="forgot-email">Email</FieldLabel>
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
                {form.formState.isSubmitting ? "One moment…" : "Send the link"}
              </Button>
              <Link href="/login" className="text-center text-muted-foreground text-sm underline underline-offset-4">
                Back to sign in
              </Link>
            </FieldGroup>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
