import { GlobeIcon, LaptopIcon } from "@phosphor-icons/react/dist/ssr";
import { cookieOnlyHeaders } from "@track/auth";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { RevokeDeviceButton } from "@/components/revoke-device-button";
import { RevokeOthersButton } from "@/components/revoke-others-button";
import { SignOutButton } from "@/components/sign-out-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { accountsEnabled, authMode } from "@/lib/auth-mode";
import { describeUserAgent } from "@/lib/devices";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const metadata: Metadata = { title: "Devices" };

/** A moment on the viewer's clock, e.g. "27 Nov 2026, 16:41". */
const when = (zone: string, d: Date) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: zone, dateStyle: "medium", timeStyle: "short" }).format(d);

/** The owner's logins: this browser and every machine that ran `track login`, each of which can be ended. */
export default async function Page() {
  if (!accountsEnabled()) notFound();
  const session = await requireSession("/settings/devices");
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
        <CardTitle>Devices</CardTitle>
        <CardDescription>
          Everything signed in as {session.email}: this browser, and each machine that ran <code>track login</code>.
          Logging a device out stops its sync at once.
        </CardDescription>
        {devices.length > 1 && (
          <CardAction>
            <RevokeOthersButton count={devices.length - 1} />
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {devices.length === 0 ? (
          <EmptyState title="No devices" />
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
                    {d.current && <Badge variant="secondary">This browser</Badge>}
                  </div>
                  <div className="text-muted-foreground text-sm">
                    Logged in {when(session.zone, d.createdAt)} · last active {when(session.zone, d.updatedAt)} · valid
                    until {when(session.zone, d.expiresAt)}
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
