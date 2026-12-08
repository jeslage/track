import { GlobeIcon, LaptopIcon } from "@phosphor-icons/react/dist/ssr";
import { cookieOnlyHeaders } from "@track/auth";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/empty-state";
import { RevokeDeviceButton } from "@/components/revoke-device-button";
import { RevokeOthersButton } from "@/components/revoke-others-button";
import { SignOutButton } from "@/components/sign-out-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { accountsEnabled, authMode } from "@/lib/auth-mode";
import { describeUserAgent } from "@/lib/devices";
import { intlTag } from "@/lib/locales";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings.devices");
  return { title: t("title") };
}

/** A moment on the viewer's clock, e.g. "27 Nov 2026, 16:41". */
const when = (locale: string, zone: string, d: Date) =>
  new Intl.DateTimeFormat(intlTag(locale), {
    timeZone: zone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(d);

/** The owner's logins: this browser and every machine that ran `track login`, each of which can be ended. */
export default async function Page() {
  if (!accountsEnabled()) notFound();
  const session = await requireSession("/settings/devices");
  const t = await getTranslations("settings.devices");
  const locale = await getLocale();
  const sessions = await authMode().auth.api.listSessions({ headers: cookieOnlyHeaders(await headers()) });
  // Only what the page needs. Never the token: it is a working login.
  const devices = sessions
    .map((s) => ({
      id: s.id,
      ...describeUserAgent(s.userAgent),
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
      expiresAt: s.expiresAt,
      current: s.id === session.sessionId,
    }))
    .sort((a, b) => Number(b.current) - Number(a.current) || b.updatedAt.getTime() - a.updatedAt.getTime());

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>
          {t.rich("description", { email: session.email ?? "", code: (chunks) => <code>{chunks}</code> })}
        </CardDescription>
        {devices.length > 1 && (
          <CardAction>
            <RevokeOthersButton count={devices.length - 1} />
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {devices.length === 0 ? (
          <EmptyState title={t("empty")} />
        ) : (
          <ul className="divide-y">
            {devices.map((d) => (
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
                      created: when(locale, session.zone, d.createdAt),
                      active: when(locale, session.zone, d.updatedAt),
                      expires: when(locale, session.zone, d.expiresAt),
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
  );
}
