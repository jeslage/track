import { organizationZone, userLocale, userZone } from "@track/auth";
import { can, getMeta, ZONE_META_KEY } from "@track/core";
import { isZone } from "@track/core/pure";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LocaleForm } from "@/components/locale-form";
import { ThemeForm } from "@/components/theme-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ZoneForm } from "@/components/zone-form";
import { accountsEnabled } from "@/lib/auth-mode";
import { LOCALE_META_KEY } from "@/lib/locale-cookie";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings.tabs");
  return { title: t("preferences") };
}

/** How times are shown: your own zone, and (for those who may) the zone the organization's reports are cut in. */
export default async function Page() {
  const session = await requireSession("/settings/preferences");
  const accounts = accountsEnabled();
  const stored = accounts
    ? session.actor.userId
      ? userZone(session.actor.userId)
      : undefined
    : (() => {
        const v = getMeta(ZONE_META_KEY);
        return isZone(v) ? v : undefined;
      })();
  const t = await getTranslations("settings");
  const storedLocale = accounts
    ? session.actor.userId
      ? userLocale(session.actor.userId)
      : undefined
    : getMeta(LOCALE_META_KEY);
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{t("language.title")}</CardTitle>
          <CardDescription>{t("language.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <LocaleForm
            current={storedLocale ?? ""}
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
          <ThemeForm current={session.theme} />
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
            kind="display"
            current={stored ?? ""}
            effective={session.zone}
            automaticLabel={t(accounts ? "timeZone.automaticBrowser" : "timeZone.automaticComputer")}
          />
        </CardContent>
      </Card>

      {accounts && can(session.actor, "org:update") && (
        <Card>
          <CardHeader>
            <CardTitle>{t("orgZone.title")}</CardTitle>
            <CardDescription>{t("orgZone.description")}</CardDescription>
          </CardHeader>
          <CardContent>
            <ZoneForm kind="organization" current={organizationZone()} effective={session.reportZone} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
