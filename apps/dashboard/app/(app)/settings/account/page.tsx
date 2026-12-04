import { memberName, membershipOf, organizationName } from "@track/auth";
import { ROLE_LABELS } from "@track/core/pure";
import { mailEnabled } from "@track/mail";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PasswordCard } from "@/components/password-card";
import { ProfileFormCard } from "@/components/profile-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { accountsEnabled } from "@/lib/auth-mode";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const metadata: Metadata = { title: "Account" };

/** Who you are on this server, in cards: your profile, your password, and what the owner set for you. */
export default async function Page() {
  if (!accountsEnabled()) notFound();
  const session = await requireSession("/settings/account");
  const membership = session.actor.userId ? membershipOf(session.actor.userId) : undefined;
  const rows: [string, string][] = [
    ["Email", session.email ?? "–"],
    ["Role", membership ? ROLE_LABELS[membership.role] : "–"],
    ["Organization", organizationName()],
  ];
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>
            What the people you work with see: on entries, in Members and in invitation mails.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProfileFormCard name={session.actor.userId ? memberName(session.actor.userId) : ""} />
        </CardContent>
      </Card>

      <PasswordCard email={session.email ?? ""} mailOn={mailEnabled()} />

      <Card>
        <CardHeader>
          <CardTitle>Account</CardTitle>
          <CardDescription>
            Your role is set by the owner. To change your email address, ask the owner to remove you and invite the new
            one.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="divide-y text-sm">
            {rows.map(([label, value]) => (
              <div key={label} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
                <dt className="w-32 shrink-0 text-muted-foreground">{label}</dt>
                <dd className="min-w-0 flex-1 truncate">{value}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}
