import { useParams } from "@tanstack/react-router";
import { signUpInvited } from "@track/shared/auth-client";
import { type JoinForm, joinForm } from "@track/shared/schemas";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useSession } from "@/lib/session";
import { useZodResolver } from "@/lib/use-zod-resolver";
import { type InvitationInfo, useInvitation } from "@/lib/web-config";
import { AuthCard, AuthPage, goTo } from "./auth-card";

/** `/invite/<id>`: the page behind an invitation link. Anyone with the link sees which email it is for, nothing more. */
export function JoinPage() {
  const t = useTranslations("auth.join");
  const { id } = useParams({ strict: false }) as { id: string };
  const session = useSession();
  const invitation = useInvitation(id);
  useEffect(() => {
    if (session.data) goTo("/");
  }, [session.data]);
  if (session.isPending || session.data || invitation.isPending) return null;
  return (
    <AuthPage title={t("metaTitle")}>
      {invitation.data ? (
        <JoinCard invitationId={id} invitation={invitation.data} />
      ) : (
        <div className="max-w-sm space-y-2 text-center">
          <h1 className="font-semibold text-lg">{t("invalidTitle")}</h1>
          <p className="text-muted-foreground text-sm">{t("invalidDescription")}</p>
        </div>
      )}
    </AuthPage>
  );
}

function JoinCard({ invitationId, invitation }: { invitationId: string; invitation: InvitationInfo }) {
  const t = useTranslations("auth");
  const [error, setError] = useState<string | null>(null);
  const form = useForm<JoinForm>({ resolver: useZodResolver(joinForm), defaultValues: { name: "", password: "" } });

  async function submit(values: JoinForm) {
    setError(null);
    const result = await signUpInvited(values.name, invitation.email, values.password, invitationId);
    if (!result.ok) return setError(result.error);
    goTo("/");
  }

  return (
    <AuthCard
      brand={t("brand")}
      title={t("join.title")}
      description={t("join.description", { role: t(`join.roles.${invitation.role}`), email: invitation.email })}
    >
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
    </AuthCard>
  );
}
