"use client";

import { usePathname } from "next/navigation";
import { RouteTabs } from "@/components/route-tabs";

const TABS = [
  { value: "account", label: "Account", href: "/settings/account" },
  { value: "devices", label: "Devices", href: "/settings/devices" },
];

/** The sub-navigation of the settings pages; the active tab is the one whose path the page is on. */
export function SettingsTabs() {
  const pathname = usePathname();
  const value = TABS.find((t) => pathname === t.href || pathname.startsWith(`${t.href}/`))?.value ?? "account";
  return <RouteTabs value={value} tabs={TABS} />;
}
