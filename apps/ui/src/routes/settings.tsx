import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "use-intl";
import { LocaleForm } from "@/components/locale-form";
import { PageHeader } from "@/components/page-header";
import { SyncCard } from "@/components/sync-card";
import { ThemeForm } from "@/components/theme-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ZoneForm } from "@/components/zone-form";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { isDesktop } from "@/lib/target";

/** How the app looks and how times are shown: language, color theme and time zone. */
export function SettingsPage() {
  const t = useTranslations("settings");
  const prefs = useQuery({ queryKey: ["preferences.get"], queryFn: () => api.preferences.get() });
  const session = useSession().data;
  return (
    <>
      <PageHeader title={t("title")} />
      <div className="max-w-3xl space-y-6 p-6">
        {prefs.data && session && (
          <>
            {isDesktop && <SyncCard />}
            <Card>
              <CardHeader>
                <CardTitle>{t("language.title")}</CardTitle>
                <CardDescription>{t("language.description")}</CardDescription>
              </CardHeader>
              <CardContent>
                <LocaleForm current={prefs.data.locale} automaticLabel={t("language.automaticLocal")} />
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
                <CardDescription>{t("timeZone.descriptionLocal")}</CardDescription>
              </CardHeader>
              <CardContent>
                <ZoneForm
                  current={prefs.data.zone}
                  effective={session.zone}
                  automaticLabel={t("timeZone.automaticComputer")}
                />
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </>
  );
}
