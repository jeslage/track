import { GlobeIcon, LaptopIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { intlTag } from "@track/shared/locales";
import { useLocale, useTranslations } from "use-intl";
import { EmptyState } from "@/components/empty-state";
import { RevokeDeviceButton } from "@/components/revoke-device-button";
import { RevokeOthersButton } from "@/components/revoke-others-button";
import { SettingsFrame } from "@/components/settings-frame";
import { SignOutButton } from "@/components/sign-out-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

/** The person's logins: this browser and every machine that ran `track login`, each of which can be ended. */
export function SettingsDevicesPage() {
  const t = useTranslations("settings.devices");
  const locale = useLocale();
  const session = useSession().data;
  const zone = session?.zone ?? "UTC";
  const devices = useQuery({ queryKey: ["account.devices"], queryFn: () => api.account.devices(), retry: false });
  const when = (iso: string) =>
    new Intl.DateTimeFormat(intlTag(locale), { timeZone: zone, dateStyle: "medium", timeStyle: "short" }).format(
      new Date(iso),
    );
  const list = devices.data;
  return (
    <SettingsFrame active="devices">
      {list && (
        <Card>
          <CardHeader>
            <CardTitle>{t("title")}</CardTitle>
            <CardDescription>
              {t.rich("description", {
                email: session?.account?.email ?? "",
                code: (chunks) => <code>{chunks}</code>,
              })}
            </CardDescription>
            {list.length > 1 && (
              <CardAction>
                <RevokeOthersButton count={list.length - 1} />
              </CardAction>
            )}
          </CardHeader>
          <CardContent>
            {list.length === 0 ? (
              <EmptyState title={t("empty")} />
            ) : (
              <ul className="divide-y">
                {list.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                    {d.kind === "cli" ? (
                      <LaptopIcon className="size-5 shrink-0" />
                    ) : (
                      <GlobeIcon className="size-5 shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 font-medium">
                        <span className="truncate">{d.name}</span>
                        {d.current && <Badge variant="secondary">{t("thisBrowser")}</Badge>}
                      </div>
                      <div className="text-muted-foreground text-sm">
                        {t("activity", {
                          created: when(d.createdAt),
                          active: when(d.updatedAt),
                          expires: when(d.expiresAt),
                        })}
                      </div>
                    </div>
                    {d.current ? <SignOutButton /> : <RevokeDeviceButton id={d.id} name={d.name} />}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </SettingsFrame>
  );
}
