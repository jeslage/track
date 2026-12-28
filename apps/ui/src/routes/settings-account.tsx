import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "use-intl";
import { PasswordCard } from "@/components/password-card";
import { ProfileFormCard } from "@/components/profile-form";
import { SettingsFrame } from "@/components/settings-frame";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";

/** Who you are on this server, in cards: your profile, your password, and what the owner set for you. */
export function SettingsAccountPage() {
  const t = useTranslations("settings");
  const account = useQuery({ queryKey: ["account.get"], queryFn: () => api.account.get(), retry: false });
  const a = account.data;
  const roleLabel = useTranslations("members.roles");
  const rows: [string, string][] = a
    ? [
        [t("account.email"), a.email || "–"],
        [t("account.role"), a.role ? roleLabel(a.role) : "–"],
        [t("account.organization"), a.organization],
      ]
    : [];
  return (
    <SettingsFrame active="account">
      {a && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("profile.title")}</CardTitle>
              <CardDescription>{t("profile.description")}</CardDescription>
            </CardHeader>
            <CardContent>
              {/* A new key after a save, so the field starts from the name the server now holds. */}
              <ProfileFormCard key={a.name} name={a.name} />
            </CardContent>
          </Card>
          <PasswordCard email={a.email} mailOn={a.mailOn} />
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
      )}
    </SettingsFrame>
  );
}
