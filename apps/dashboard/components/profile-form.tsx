"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { updateName } from "@/lib/auth-client";
import { type ProfileForm, profileForm } from "@/lib/schemas";

/** Your display name: what other people see in the Members page, on entries and in invitation mails. */
export function ProfileFormCard({ name }: { name: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<ProfileForm>({ resolver: zodResolver(profileForm) as never, defaultValues: { name } });

  async function submit(values: ProfileForm) {
    setError(null);
    const result = await updateName(values.name);
    if (!result.ok) return setError(result.error);
    form.reset({ name: values.name });
    toast.success("Name saved");
    router.refresh();
  }

  return (
    <form className="flex flex-wrap items-start gap-3" onSubmit={form.handleSubmit(submit)} noValidate>
      <Controller
        control={form.control}
        name="name"
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid} className="min-w-64 flex-1">
            <FieldLabel htmlFor="profile-name">Name</FieldLabel>
            <Input id="profile-name" autoComplete="name" aria-invalid={fieldState.invalid} {...field} />
            {fieldState.invalid ? (
              <FieldError errors={[fieldState.error]} />
            ) : (
              <FieldDescription>Shown to the people you work with.</FieldDescription>
            )}
            {error && <FieldError>{error}</FieldError>}
          </Field>
        )}
      />
      <Button type="submit" className="mt-6" disabled={form.formState.isSubmitting || !form.formState.isDirty}>
        {form.formState.isSubmitting ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
