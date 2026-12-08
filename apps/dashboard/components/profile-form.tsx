"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { updateName } from "@/lib/auth-client";
import { type ProfileForm, profileForm } from "@/lib/schemas";

/** Your display name: what other people see in the Members page, on entries and in invitation mails. */
export function ProfileFormCard({ name }: { name: string }) {
  const t = useTranslations("settings.profile");
  const tc = useTranslations("common");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<ProfileForm>({ resolver: zodResolver(profileForm) as never, defaultValues: { name } });

  async function submit(values: ProfileForm) {
    setError(null);
    const result = await updateName(values.name);
    if (!result.ok) return setError(result.error);
    form.reset({ name: values.name });
    toast.success(t("saved"));
    router.refresh();
  }

  return (
    <form onSubmit={form.handleSubmit(submit)} noValidate>
      <Controller
        control={form.control}
        name="name"
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor="profile-name">{t("name")}</FieldLabel>
            <div className="flex items-center gap-3">
              <Input
                id="profile-name"
                autoComplete="name"
                aria-invalid={fieldState.invalid}
                className="min-w-0 flex-1"
                {...field}
              />
              <Button type="submit" disabled={form.formState.isSubmitting || !form.formState.isDirty}>
                {form.formState.isSubmitting ? tc("saving") : tc("save")}
              </Button>
            </div>
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            {error && <FieldError>{error}</FieldError>}
          </Field>
        )}
      />
    </form>
  );
}
