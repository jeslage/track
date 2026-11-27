"use client";

import { usePathname } from "next/navigation";
import { RouteTabs } from "@/components/route-tabs";

const ACCOUNT_TABS = [
  { value: "account", label: "Account", href: "/settings/account" },
  { value: "preferences", label: "Preferences", href: "/settings/preferences" },
  { value: "devices", label: "Devices", href: "/settings/devices" },
];
const LOCAL_TABS = [{ value: "preferences", label: "Preferences", href: "/settings/preferences" }];

/** The sub-navigation of the settings pages; the active tab is the one whose path the page is on. */
export function SettingsTabs({ accounts }: { accounts: boolean }) {
  const pathname = usePathname();
  const tabs = accounts ? ACCOUNT_TABS : LOCAL_TABS;
  const value = tabs.find((t) => pathname === t.href || pathname.startsWith(`${t.href}/`))?.value ?? tabs[0].value;
  return <RouteTabs value={value} tabs={tabs} />;
}
