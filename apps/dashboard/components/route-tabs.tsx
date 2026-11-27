"use client";

import {
  DevicesIcon,
  FileTextIcon,
  FolderSimpleIcon,
  SquaresFourIcon,
  TimerIcon,
  UserCircleIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

/** Icons by tab value (same ones as the sidebar); a function can't cross from a server page, so they live here. */
const ICONS: Record<string, ReactNode> = {
  overview: <SquaresFourIcon />,
  projects: <FolderSimpleIcon />,
  entries: <TimerIcon />,
  reports: <FileTextIcon />,
  team: <UsersThreeIcon />,
  account: <UserCircleIcon />,
  devices: <DevicesIcon />,
};

/**
 * Tab bar for a detail page. The active tab lives in the URL (`?tab=`), so each trigger is a real link
 * and the page renders the panel on the server. `count` is shown as a muted number after the label.
 */
export function RouteTabs({
  value,
  tabs,
}: {
  value: string;
  tabs: { value: string; label: string; href: string; count?: number }[];
}) {
  return (
    <Tabs value={value}>
      <TabsList
        variant="line"
        className="h-auto w-full justify-start gap-2 overflow-x-auto p-0 shadow-[inset_0_-2px_0_var(--border)] group-data-horizontal/tabs:h-auto"
      >
        {tabs.map((t) => (
          <TabsTrigger
            key={t.value}
            value={t.value}
            nativeButton={false}
            render={<Link href={t.href} />}
            className="group/trigger h-10 flex-none rounded-none px-0 data-active:text-primary! dark:data-active:text-primary! after:bg-primary! group-data-horizontal/tabs:after:-bottom-px group-data-horizontal/tabs:after:h-0.5"
          >
            <span className="inline-flex items-center gap-2 rounded-md px-1.5 py-1 transition-colors group-hover/trigger:bg-muted">
              {ICONS[t.value]}
              {t.label}
              {t.count !== undefined && <span className="text-muted-foreground text-xs tabular-nums">{t.count}</span>}
            </span>
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
