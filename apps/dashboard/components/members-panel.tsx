"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CopyIcon, TrashIcon } from "@phosphor-icons/react";
import { formatDay, type Role } from "@track/core/pure";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useZone } from "@/components/zone-context";
import {
  cancelInvitationAction,
  changeRoleAction,
  inviteAction,
  removeMemberAction,
  resendInvitationAction,
} from "@/lib/actions/members";
import { intlTag } from "@/lib/locales";
import type { InvitationView, MemberView } from "@/lib/members";
import { type InviteForm, inviteForm } from "@/lib/schemas";

const INVITE_ROLES: readonly Role[] = ["member", "admin"];

const when = (zone: string, iso: string, locale: string) => formatDay(zone, iso, {}, intlTag(locale));

async function copy(text: string, labels: { copied: string; copyThis: string }) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(labels.copied);
  } catch {
    toast.message(labels.copyThis, { description: text, duration: 20000 });
  }
}

/**
 * Members and invitations. An invitation is a link (no email is sent): copy it and send it yourself. Only the owner
 * changes roles and removes people; an admin can invite members.
 */
export function MembersPanel({
  members,
  invitations,
  canManage,
  canInviteAdmins,
  canAssign,
  mailOn,
}: {
  members: MemberView[];
  invitations: InvitationView[];
  canManage: boolean;
  canInviteAdmins: boolean;
  /** May open a person's page to assign them to clients and projects. */
  canAssign: boolean;
  /** The server can send mail: invitations are mailed, and there is a Resend. */
  mailOn: boolean;
}) {
  const t = useTranslations("members");
  const locale = useLocale();
  const tp = useTranslations("members.panel");
  const roleLabel = (r: Role) => t(`roles.${r}`);
  const roleItems = (roles: readonly Role[]) => roles.map((r) => ({ value: r, label: roleLabel(r) }));
  const copyLabels = { copied: tp("linkCopied"), copyThis: tp("copyThisLink") };
  const router = useRouter();
  const zone = useZone();
  const [pending, start] = useTransition();
  const [link, setLink] = useState<string>();
  const form = useForm<InviteForm>({
    resolver: zodResolver(inviteForm) as never,
    defaultValues: { email: "", role: "member" },
  });
  const inviteRoles = INVITE_ROLES.filter((r) => r !== "admin" || canInviteAdmins);

  async function invite(values: InviteForm) {
    setLink(undefined);
    const result = await inviteAction(values);
    if (!result.ok) return void form.setError("email", { message: result.error });
    const url = `${window.location.origin}${result.data.path}`;
    setLink(url);
    form.reset({ email: "", role: values.role });
    const { mail } = result.data;
    if (mail.status === "sent") toast.success(tp("invitationSent", { email: values.email }));
    else if (mail.status === "failed")
      toast.warning(tp("mailFailed", { error: mail.error }), {
        duration: 12000,
      });
    else toast.success(result.data.message);
    router.refresh();
  }

  const run = (fn: () => Promise<{ ok: boolean; error?: string; data?: { message: string } }>) =>
    start(async () => {
      const result = await fn();
      if (result.ok) toast.success(result.data?.message);
      else toast.error(result.error);
      router.refresh();
    });

  return (
    <div className="max-w-3xl space-y-8 p-6">
      <section className="space-y-3">
        <h2 className="font-medium">{tp("inviteHeading")}</h2>
        <form className="flex flex-wrap items-start gap-3" onSubmit={form.handleSubmit(invite)} noValidate>
          <Controller
            control={form.control}
            name="email"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="min-w-64 flex-1">
                <FieldLabel htmlFor="invite-email">{tp("email")}</FieldLabel>
                <Input id="invite-email" type="email" autoComplete="off" aria-invalid={fieldState.invalid} {...field} />
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />
          <Controller
            control={form.control}
            name="role"
            render={({ field }) => (
              <Field className="w-44">
                <FieldLabel htmlFor="invite-role">{tp("role")}</FieldLabel>
                <Select
                  items={roleItems(inviteRoles)}
                  value={field.value}
                  onValueChange={(v) => v && field.onChange(v)}
                >
                  <SelectTrigger id="invite-role" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {inviteRoles.map((r) => (
                      <SelectItem key={r} value={r}>
                        {roleLabel(r)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
          />
          <Button type="submit" className="self-end" disabled={form.formState.isSubmitting}>
            {tp("createInvitation")}
          </Button>
        </form>
        {link && (
          <div className="flex items-center gap-2 rounded-lg border p-3 text-sm">
            <code className="min-w-0 flex-1 truncate">{link}</code>
            <Button variant="outline" size="sm" onClick={() => copy(link, copyLabels)}>
              <CopyIcon data-icon="inline-start" /> {tp("copy")}
            </Button>
          </div>
        )}
        <p className="text-muted-foreground text-sm">{mailOn ? tp("helpMailed") : tp("helpNoMail")}</p>
      </section>

      {invitations.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-medium">{tp("waiting")}</h2>
          <ul className="divide-y rounded-lg border">
            {invitations.map((i) => (
              <li key={i.id} className="flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{i.email}</div>
                  <div className="text-muted-foreground text-sm">
                    {tp("roleExpires", { role: roleLabel(i.role), date: when(zone, i.expiresAt, locale) })}
                  </div>
                </div>
                {mailOn && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={pending}
                    onClick={() =>
                      start(async () => {
                        const result = await resendInvitationAction({ id: i.id });
                        if (!result.ok) return void toast.error(result.error);
                        if (result.data.mail.status === "sent") toast.success(result.data.message);
                        else if (result.data.mail.status === "failed") toast.warning(result.data.mail.error);
                      })
                    }
                  >
                    {tp("resend")}
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => copy(`${window.location.origin}/invite/${i.id}`, copyLabels)}
                >
                  <CopyIcon data-icon="inline-start" /> {tp("copyLink")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={pending}
                  onClick={() => run(() => cancelInvitationAction({ id: i.id }))}
                >
                  {tp("cancel")}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="font-medium">{tp("people")}</h2>
        <ul className="divide-y rounded-lg border">
          {members.map((m) => (
            <li key={m.userId} className="flex items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 font-medium">
                  {canAssign ? (
                    <Link href={`/members/${encodeURIComponent(m.userId)}`} className="truncate hover:underline">
                      {m.name}
                    </Link>
                  ) : (
                    <span className="truncate">{m.name}</span>
                  )}
                  {m.you && <Badge variant="secondary">{tp("you")}</Badge>}
                </div>
                <div className="text-muted-foreground truncate text-sm">
                  {m.email}
                  {m.assigned && (
                    <>
                      {" · "}
                      {m.assigned.clients + m.assigned.projects === 0
                        ? tp("noAccess")
                        : [
                            m.assigned.clients && tp("clientCount", { count: m.assigned.clients }),
                            m.assigned.projects && tp("projectCount", { count: m.assigned.projects }),
                          ]
                            .filter(Boolean)
                            .join(", ")}
                    </>
                  )}
                </div>
              </div>
              {m.role === "owner" || !canManage ? (
                <Badge variant="outline">{roleLabel(m.role)}</Badge>
              ) : (
                <Select
                  items={roleItems(INVITE_ROLES)}
                  value={m.role}
                  onValueChange={(v) =>
                    v && v !== m.role && run(() => changeRoleAction({ userId: m.userId, role: v as never }))
                  }
                >
                  <SelectTrigger className="w-40" aria-label={tp("roleOf", { name: m.name })}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {INVITE_ROLES.map((r) => (
                      <SelectItem key={r} value={r}>
                        {roleLabel(r)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {canManage && m.role !== "owner" && !m.you && (
                <AlertDialog>
                  <AlertDialogTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={tp("remove", { name: m.name })}
                        disabled={pending}
                      />
                    }
                  >
                    <TrashIcon />
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>{tp("removeTitle", { name: m.name })}</AlertDialogTitle>
                      <AlertDialogDescription>{tp("removeDescription")}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>{tp("cancel")}</AlertDialogCancel>
                      <AlertDialogAction
                        variant="destructive"
                        onClick={() => run(() => removeMemberAction({ userId: m.userId }))}
                      >
                        {tp("removeConfirm")}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
