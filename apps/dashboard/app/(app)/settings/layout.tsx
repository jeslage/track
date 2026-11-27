import type { ReactNode } from "react";
import { PageHeader } from "@/components/page-header";
import { SettingsTabs } from "@/components/settings-tabs";
import { accountsEnabled } from "@/lib/auth-mode";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Settings of the signed-in person: their account, preferences and devices. Without accounts only preferences. */
export default async function SettingsLayout({ children }: { children: ReactNode }) {
  await requireSession("/settings");
  return (
    <>
      <PageHeader title="Settings" />
      <div className="max-w-3xl space-y-6 p-6">
        <SettingsTabs accounts={accountsEnabled()} />
        {children}
      </div>
    </>
  );
}
