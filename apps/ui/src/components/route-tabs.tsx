import {
  BriefcaseIcon,
  DevicesIcon,
  FileTextIcon,
  SlidersIcon,
  SquaresFourIcon,
  TimerIcon,
  UserCircleIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { LineTabsList, LineTabsTrigger } from "@/components/line-tabs";
import { Tabs } from "@/components/ui/tabs";

/** Icons by tab value (same ones as the sidebar); a function can't cross from a server page, so they live here. */
const ICONS: Record<string, ReactNode> = {
  overview: <SquaresFourIcon />,
  projects: <BriefcaseIcon />,
  entries: <TimerIcon />,
  reports: <FileTextIcon />,
  team: <UsersThreeIcon />,
  account: <UserCircleIcon />,
  preferences: <SlidersIcon />,
  devices: <DevicesIcon />,
};

/**
 * Tab bar for a detail page. The active tab lives in the URL (`?tab=`), so each trigger is a real link. `count` is shown as a muted number after the label.
 */
export function RouteTabs({
  value,
  tabs,
}: {
  value: string;
  tabs: { value: string; label: string; search?: Record<string, string>; to?: string; count?: number }[];
}) {
  return (
    <Tabs value={value}>
      <LineTabsList>
        {tabs.map((t) => (
          <LineTabsTrigger
            key={t.value}
            value={t.value}
            nativeButton={false}
            render={<Link to={(t.to ?? ".") as never} search={(t.search ?? {}) as never} />}
          >
            {ICONS[t.value]}
            {t.label}
            {t.count !== undefined && <span className="text-muted-foreground text-xs tabular-nums">{t.count}</span>}
          </LineTabsTrigger>
        ))}
      </LineTabsList>
    </Tabs>
  );
}
