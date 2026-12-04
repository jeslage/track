import { organizationZone, userZone } from "@track/auth";
import { can, getMeta, ZONE_META_KEY } from "@track/core";
import { isZone } from "@track/core/pure";
import type { Metadata } from "next";
import { ThemeForm } from "@/components/theme-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ZoneForm } from "@/components/zone-form";
import { accountsEnabled } from "@/lib/auth-mode";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const metadata: Metadata = { title: "Preferences" };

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
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Theme</CardTitle>
          <CardDescription>
            The colors of the dashboard. Each theme has a light and a dark version; the sun and moon button in the
            header picks between them.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ThemeForm current={session.theme} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Time zone</CardTitle>
          <CardDescription>
            Times, days and the week on your dashboard, and the times you type into forms, use this zone.
            {accounts
              ? " Automatic follows your browser."
              : " Automatic follows this computer; `track config timezone` sets the same thing for the terminal."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ZoneForm
            kind="display"
            current={stored ?? ""}
            effective={session.zone}
            automaticLabel={accounts ? "Automatic (my browser)" : "Automatic (this computer)"}
          />
        </CardContent>
      </Card>

      {accounts && can(session.actor, "org:update") && (
        <Card>
          <CardHeader>
            <CardTitle>Organization time zone</CardTitle>
            <CardDescription>
              Reports and CSV exports cut days and months in this zone, so everyone sees the same monthly totals.
              Changing it can move entries from one report month to another.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ZoneForm kind="organization" current={organizationZone()} effective={session.reportZone} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
