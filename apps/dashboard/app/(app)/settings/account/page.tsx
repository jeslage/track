import { memberName, membershipOf, organizationName } from "@track/auth";
import { ROLE_LABELS } from "@track/core/pure";
import { mailEnabled } from "@track/mail";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PasswordCard } from "@/components/password-card";
import { ProfileFormCard } from "@/components/profile-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { accountsEnabled } from "@/lib/auth-mode";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings.account");
  return { title: t("title") };
}

/** Who you are on this server, in cards: your profile, your password, and what the owner set for you. */
export default async function Page() {
  if (!accountsEnabled()) notFound();
  const session = await requireSession("/settings/account");
  const t = await getTranslations("settings");
  const membership = session.actor.userId ? membershipOf(session.actor.userId) : undefined;
  const rows: [string, string][] = [
    [t("account.email"), session.email ?? "–"],
    [t("account.role"), membership ? ROLE_LABELS[membership.role] : "–"],
    [t("account.organization"), organizationName()],
  ];
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{t("profile.title")}</CardTitle>
          <CardDescription>{t("profile.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <ProfileFormCard name={session.actor.userId ? memberName(session.actor.userId) : ""} />
        </CardContent>
      </Card>

      <PasswordCard email={session.email ?? ""} mailOn={mailEnabled()} />

      <Card>
        <CardHeader>
          <CardTitle>{t("account.title")}</CardTitle>
          <CardDescription>{t("account.description")}</CardDescription>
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
