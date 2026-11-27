"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { changePassword } from "@/lib/auth-client";
import { type ChangePasswordForm, changePasswordForm } from "@/lib/schemas";

/** Change your password while signed in. Needs the current one; this browser stays signed in. */
export function ChangePasswordFormCard() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const empty = { current: "", password: "", confirm: "", signOutElsewhere: true };
  const form = useForm<ChangePasswordForm>({
    resolver: zodResolver(changePasswordForm) as never,
    defaultValues: empty,
  });

  async function submit(values: ChangePasswordForm) {
    setError(null);
    const result = await changePassword(values.current, values.password, values.signOutElsewhere);
    if (!result.ok) {
      // The server says "Invalid password" for a wrong current one: put it where the mistake is.
      if (/invalid password|incorrect/i.test(result.error))
        return form.setError("current", { message: "That isn't your current password" });
      return setError(result.error);
    }
    form.reset(empty);
    toast.success(
      values.signOutElsewhere
        ? "Password changed. Your other logins were ended: run `track login` again on your machines."
        : "Password changed.",
    );
    router.refresh();
  }

  return (
    <form className="max-w-sm space-y-4" onSubmit={form.handleSubmit(submit)} noValidate>
      <Controller
        control={form.control}
        name="current"
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor="pw-current">Current password</FieldLabel>
            <Input
              id="pw-current"
              type="password"
              autoComplete="current-password"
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
            <FieldLabel htmlFor="pw-new">New password</FieldLabel>
            <Input
              id="pw-new"
              type="password"
              autoComplete="new-password"
              aria-invalid={fieldState.invalid}
              {...field}
            />
            {fieldState.invalid ? (
              <FieldError errors={[fieldState.error]} />
            ) : (
              <FieldDescription>At least 8 characters.</FieldDescription>
            )}
          </Field>
        )}
      />
      <Controller
        control={form.control}
        name="confirm"
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor="pw-confirm">Repeat it</FieldLabel>
            <Input
              id="pw-confirm"
              type="password"
              autoComplete="new-password"
              aria-invalid={fieldState.invalid}
              {...field}
            />
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        )}
      />
      <Controller
        control={form.control}
        name="signOutElsewhere"
        render={({ field }) => (
          <Field orientation="horizontal">
            <Switch id="pw-elsewhere" checked={field.value} onCheckedChange={field.onChange} />
            <div className="space-y-1">
              <FieldLabel htmlFor="pw-elsewhere">Sign me out everywhere else</FieldLabel>
              <FieldDescription>
                Ends your other browsers and every machine that ran <code>track login</code>. This browser stays signed
                in.
              </FieldDescription>
            </div>
          </Field>
        )}
      />
      {error && <FieldError>{error}</FieldError>}
      <Button type="submit" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? "Changing…" : "Change password"}
      </Button>
    </form>
  );
}
