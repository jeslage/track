"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { RouteTabs } from "@/components/route-tabs";

const ACCOUNT_TABS = [
  { value: "account", href: "/settings/account" },
  { value: "preferences", href: "/settings/preferences" },
  { value: "devices", href: "/settings/devices" },
];
const LOCAL_TABS = [{ value: "preferences", href: "/settings/preferences" }];

/** The sub-navigation of the settings pages; the active tab is the one whose path the page is on. */
export function SettingsTabs({ accounts }: { accounts: boolean }) {
  const t = useTranslations("settings.tabs");
  const pathname = usePathname();
  const base = accounts ? ACCOUNT_TABS : LOCAL_TABS;
  const value = base.find((x) => pathname === x.href || pathname.startsWith(`${x.href}/`))?.value ?? base[0].value;
  const tabs = base.map((x) => ({ ...x, label: t(x.value) }));
  return <RouteTabs value={value} tabs={tabs} />;
}
