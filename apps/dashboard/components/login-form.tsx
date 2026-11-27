"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
    if (setup && needsSetupCode && !code) return setError("Enter the setup code from the server's log.");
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
          track
        </div>
        <CardTitle>{setup ? "Create your account" : "Sign in"}</CardTitle>
        <CardDescription>
          {setup
            ? "This is the owner account of this server. Nobody else can register after you."
            : "Sign in to see and change your time entries."}
        </CardDescription>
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
                    <FieldLabel htmlFor="login-name">Name</FieldLabel>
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
                  <FieldLabel htmlFor="login-email">Email</FieldLabel>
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
                  <FieldLabel htmlFor="login-password">Password</FieldLabel>
                  <Input
                    id="login-password"
                    type="password"
                    autoComplete={setup ? "new-password" : "current-password"}
                    aria-invalid={fieldState.invalid}
                    {...field}
                  />
                  {setup && !fieldState.invalid && <FieldDescription>At least 8 characters.</FieldDescription>}
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  {!setup && canReset && (
                    <Link
                      href="/forgot-password"
                      className="text-muted-foreground text-sm underline underline-offset-4"
                    >
                      Forgot password?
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
                    <FieldLabel htmlFor="login-setup-code">Setup code</FieldLabel>
                    <Input id="login-setup-code" autoComplete="off" {...field} />
                    <FieldDescription>
                      Printed in this server's log when it started (or the TRACK_SETUP_CODE you set). It keeps a
                      stranger who finds a new server from making themselves its owner.
                    </FieldDescription>
                  </Field>
                )}
              />
            )}
            {error && <FieldError>{error}</FieldError>}
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? "One moment…" : setup ? "Create account" : "Sign in"}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
