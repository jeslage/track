"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { resetPassword } from "@/lib/auth-client";
import { type TokenMemo, takeResetToken } from "@/lib/reset-token";
import { type ResetPasswordForm, resetPasswordForm } from "@/lib/schemas";

type Stage = "reading" | "form" | "invalid" | "done";

/**
 * The page the mailed link leads to. The one-time token arrives in the address (`?token=`); it is taken out of the
 * address bar at once, so it doesn't stay in the history or travel in a Referer header, and kept in memory only.
 */
export function ResetPasswordCard({ canRequestNew }: { canRequestNew: boolean }) {
  const [stage, setStage] = useState<Stage>("reading");
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const form = useForm<ResetPasswordForm>({
    resolver: zodResolver(resetPasswordForm) as never,
    defaultValues: { password: "", confirm: "" },
  });

  const memo = useRef<TokenMemo>({ done: false, token: null });
  useEffect(() => {
    // Twice in development (React's strict mode): the first run takes the token out of the address bar, so the second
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
      if (/invalid.*token|token/i.test(result.error)) return setStage("invalid");
      return setError(result.error);
    }
    setToken("");
    setStage("done");
  }

  const title =
    stage === "done" ? "Password changed" : stage === "invalid" ? "This link doesn't work" : "Choose a new password";
  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <div className="mb-2 flex items-center gap-2 font-bold text-lg">
          <Logo className="size-5 shrink-0 text-primary" />
          track
        </div>
        <CardTitle>{title}</CardTitle>
        <CardDescription>
          {stage === "done" &&
            "You were signed out everywhere, including your terminal (run `track login` again). Sign in with the new password."}
          {stage === "invalid" &&
            "It was already used, has expired, or isn't complete. Reset links work once and for an hour."}
          {stage === "form" && "You'll be signed out everywhere, including your terminal, once it is changed."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {stage === "done" && (
          <Link href="/login" className="text-sm underline underline-offset-4">
            Go to sign in
          </Link>
        )}
        {stage === "invalid" &&
          (canRequestNew ? (
            <Link href="/forgot-password" className="text-sm underline underline-offset-4">
              Ask for a new link
            </Link>
          ) : (
            <p className="text-muted-foreground text-sm">Ask whoever runs this server for a new one.</p>
          ))}
        {stage === "form" && (
          <form onSubmit={form.handleSubmit(submit)} noValidate>
            <FieldGroup>
              <Controller
                control={form.control}
                name="password"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="reset-password">New password</FieldLabel>
                    <Input
                      id="reset-password"
                      type="password"
                      autoComplete="new-password"
                      aria-invalid={fieldState.invalid}
                      {...field}
                    />
                    {!fieldState.invalid && <FieldDescription>At least 8 characters.</FieldDescription>}
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="confirm"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="reset-confirm">Repeat it</FieldLabel>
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
                {form.formState.isSubmitting ? "One moment…" : "Change password"}
              </Button>
            </FieldGroup>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
