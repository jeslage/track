import { GlobeIcon, LaptopIcon } from "@phosphor-icons/react/dist/ssr";
import { cookieOnlyHeaders } from "@track/auth";
import { headers } from "next/headers";
import { EmptyState } from "@/components/empty-state";
import { RevokeDeviceButton } from "@/components/revoke-device-button";
import { RevokeOthersButton } from "@/components/revoke-others-button";
import { SignOutButton } from "@/components/sign-out-button";
import { Badge } from "@/components/ui/badge";
import { authMode } from "@/lib/auth-mode";
import { describeUserAgent } from "@/lib/devices";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const when = (d: Date) => d.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

/** The owner's logins: this browser and every machine that ran `track login`, each of which can be ended. */
export default async function Page() {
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
      current: s.token === session.token,
    }))
    .sort((a, b) => Number(b.current) - Number(a.current) || b.updatedAt.getTime() - a.updatedAt.getTime());

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-xl text-muted-foreground text-sm">
          Everything signed in as {session.email}: this browser, and each machine that ran <code>track login</code>.
          Logging a device out stops its sync at once. To change your password, see Account.
        </p>
        {devices.length > 1 && <RevokeOthersButton count={devices.length - 1} />}
      </div>
      {devices.length === 0 ? (
        <EmptyState title="No devices" />
      ) : (
        <ul className="divide-y rounded-lg border">
          {devices.map((d) => (
            <li key={d.id} className="flex items-center gap-3 p-4">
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
                  Logged in {when(d.createdAt)} · last active {when(d.updatedAt)} · valid until {when(d.expiresAt)}
                </div>
              </div>
              {d.current ? <SignOutButton /> : <RevokeDeviceButton id={d.id} name={d.name} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
