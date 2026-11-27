"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CopyIcon, TrashIcon } from "@phosphor-icons/react";
import { formatDay, ROLE_LABELS, type Role } from "@track/core/pure";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
import type { InvitationView, MemberView } from "@/lib/members";
import { type InviteForm, inviteForm } from "@/lib/schemas";

const ROLE_ITEMS = (roles: readonly Role[]) => roles.map((r) => ({ value: r, label: ROLE_LABELS[r] }));
const INVITE_ROLES: readonly Role[] = ["member", "project_owner", "admin"];

const when = (zone: string, iso: string) => formatDay(zone, iso);

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Link copied");
  } catch {
    toast.message("Copy this link", { description: text, duration: 20000 });
  }
}

/**
 * Members and invitations. An invitation is a link (no email is sent): copy it and send it yourself. Only the owner
 * changes roles and removes people; an admin can invite members and project owners.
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
    if (mail.status === "sent") toast.success(`Invitation sent to ${values.email}`);
    else if (mail.status === "failed")
      toast.warning(`Invitation created, but the mail wasn't sent: ${mail.error} Copy the link instead.`, {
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
        <h2 className="font-medium">Invite someone</h2>
        <form className="flex flex-wrap items-start gap-3" onSubmit={form.handleSubmit(invite)} noValidate>
          <Controller
            control={form.control}
            name="email"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="min-w-64 flex-1">
                <FieldLabel htmlFor="invite-email">Email</FieldLabel>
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
                <FieldLabel htmlFor="invite-role">Role</FieldLabel>
                <Select
                  items={ROLE_ITEMS(inviteRoles)}
                  value={field.value}
                  onValueChange={(v) => v && field.onChange(v)}
                >
                  <SelectTrigger id="invite-role" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {inviteRoles.map((r) => (
                      <SelectItem key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
          />
          <Button type="submit" className="mt-6" disabled={form.formState.isSubmitting}>
            Create invitation
          </Button>
        </form>
        {link && (
          <div className="flex items-center gap-2 rounded-lg border p-3 text-sm">
            <code className="min-w-0 flex-1 truncate">{link}</code>
            <Button variant="outline" size="sm" onClick={() => copy(link)}>
              <CopyIcon data-icon="inline-start" /> Copy
            </Button>
          </div>
        )}
        <p className="text-muted-foreground text-sm">
          {mailOn
            ? "The invitation is mailed to them, and the link also works if you send it yourself. "
            : "No email is sent from this server: copy the link and send it yourself. "}
          It works once, for that email address, for 7 days.
        </p>
      </section>

      {invitations.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-medium">Waiting to join</h2>
          <ul className="divide-y rounded-lg border">
            {invitations.map((i) => (
              <li key={i.id} className="flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{i.email}</div>
                  <div className="text-muted-foreground text-sm">
                    {ROLE_LABELS[i.role]} · expires {when(zone, i.expiresAt)}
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
                    Resend
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={() => copy(`${window.location.origin}/invite/${i.id}`)}>
                  <CopyIcon data-icon="inline-start" /> Copy link
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={pending}
                  onClick={() => run(() => cancelInvitationAction({ id: i.id }))}
                >
                  Cancel
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="font-medium">People</h2>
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
                  {m.you && <Badge variant="secondary">You</Badge>}
                </div>
                <div className="text-muted-foreground truncate text-sm">
                  {m.email}
                  {m.assigned && (
                    <>
                      {" · "}
                      {m.assigned.clients + m.assigned.projects === 0
                        ? "no access yet"
                        : [
                            m.assigned.clients && `${m.assigned.clients} client${m.assigned.clients === 1 ? "" : "s"}`,
                            m.assigned.projects &&
                              `${m.assigned.projects} project${m.assigned.projects === 1 ? "" : "s"}`,
                          ]
                            .filter(Boolean)
                            .join(", ")}
                    </>
                  )}
                </div>
              </div>
              {m.role === "owner" || !canManage ? (
                <Badge variant="outline">{ROLE_LABELS[m.role]}</Badge>
              ) : (
                <Select
                  items={ROLE_ITEMS(INVITE_ROLES)}
                  value={m.role}
                  onValueChange={(v) =>
                    v && v !== m.role && run(() => changeRoleAction({ userId: m.userId, role: v as never }))
                  }
                >
                  <SelectTrigger className="w-40" aria-label={`Role of ${m.name}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {INVITE_ROLES.map((r) => (
                      <SelectItem key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {canManage && m.role !== "owner" && !m.you && (
                <AlertDialog>
                  <AlertDialogTrigger
                    render={
                      <Button variant="ghost" size="icon-sm" aria-label={`Remove ${m.name}`} disabled={pending} />
                    }
                  >
                    <TrashIcon />
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Remove {m.name}?</AlertDialogTitle>
                      <AlertDialogDescription>
                        Their account and every device they logged in stop working at once. The time they tracked stays.
                        They can be invited again.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        variant="destructive"
                        onClick={() => run(() => removeMemberAction({ userId: m.userId }))}
                      >
                        Remove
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
