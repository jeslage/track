import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "use-intl";
import { LocaleForm } from "@/components/locale-form";
import { SettingsFrame } from "@/components/settings-frame";
import { SyncCard } from "@/components/sync-card";
import { ThemeForm } from "@/components/theme-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ZoneForm } from "@/components/zone-form";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { isDesktop, isWeb } from "@/lib/target";

/** How the app looks and how times are shown: language, color theme and time zone. */
export function SettingsPage() {
  const t = useTranslations("settings");
  const prefs = useQuery({ queryKey: ["preferences.get"], queryFn: () => api.preferences.get() });
  const session = useSession().data;
  // On a server with accounts these are the person's own (not the computer's), and an owner or admin sets the report zone.
  const accounts = isWeb && !!session?.account;
  const org = useQuery({
    queryKey: ["account.orgZone"],
    queryFn: () => api.account.orgZone(),
    enabled: accounts,
    retry: false,
  });
  return (
    <SettingsFrame>
      {prefs.data && session && (
        <>
          {isDesktop && <SyncCard />}
          <Card>
            <CardHeader>
              <CardTitle>{t("language.title")}</CardTitle>
              <CardDescription>{t("language.description")}</CardDescription>
            </CardHeader>
            <CardContent>
              <LocaleForm
                current={prefs.data.locale}
                automaticLabel={t(accounts ? "language.automatic" : "language.automaticLocal")}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("theme.title")}</CardTitle>
              <CardDescription>{t("theme.description")}</CardDescription>
            </CardHeader>
            <CardContent>
              <ThemeForm current={prefs.data.theme} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("timeZone.title")}</CardTitle>
              <CardDescription>
                {t(accounts ? "timeZone.descriptionAccounts" : "timeZone.descriptionLocal")}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ZoneForm
                current={prefs.data.zone}
                effective={session.zone}
                automaticLabel={t(accounts ? "timeZone.automaticBrowser" : "timeZone.automaticComputer")}
              />
            </CardContent>
          </Card>
          {org.data?.canEdit && (
            <Card>
              <CardHeader>
                <CardTitle>{t("orgZone.title")}</CardTitle>
                <CardDescription>{t("orgZone.description")}</CardDescription>
              </CardHeader>
              <CardContent>
                <ZoneForm kind="organization" current={org.data.zone} effective={org.data.zone} />
              </CardContent>
            </Card>
          )}
        </>
      )}
    </SettingsFrame>
  );
}
