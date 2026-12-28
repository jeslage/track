import type { ReactNode } from "react";
import { useTranslations } from "use-intl";
import { PageHeader } from "@/components/page-header";
import { RouteTabs } from "@/components/route-tabs";
import { useSession } from "@/lib/session";
import { isWeb } from "@/lib/target";

const ACCOUNT_TABS = [
  { value: "account", to: "/settings/account" },
  { value: "preferences", to: "/settings" },
  { value: "devices", to: "/settings/devices" },
];

/** Header and (on a server with accounts) the tabs of the settings pages. `active` is the tab this page is. */
export function SettingsFrame({ children, active = "preferences" }: { children: ReactNode; active?: string }) {
  const t = useTranslations("settings");
  const session = useSession().data;
  const accounts = isWeb && !!session?.account;
  return (
    <>
      <PageHeader title={t("title")} />
      <div className="max-w-3xl space-y-6 p-6">
        {accounts && (
          <RouteTabs value={active} tabs={ACCOUNT_TABS.map((x) => ({ ...x, label: t(`tabs.${x.value}`) }))} />
        )}
        {children}
      </div>
    </>
  );
}
