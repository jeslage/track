import { Link } from "@tanstack/react-router";
import { Fragment, type ReactNode } from "react";
import { CommandMenuTrigger } from "@/components/command-menu";
import { PingDot } from "@/components/ping-dot";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { SidebarTrigger } from "@/components/ui/sidebar";

export type Crumb = { label: string; to: string };

/** `live` puts the pulsing live indicator before the title. */
export function PageHeader({
  title,
  parents = [],
  live = false,
  actions,
}: {
  title: string;
  parents?: Crumb[];
  live?: boolean;
  /** Buttons at the top right. */
  actions?: ReactNode;
}) {
  return (
    <header className="flex h-14 items-center gap-2 border-b px-4">
      <SidebarTrigger />
      <Breadcrumb>
        <BreadcrumbList>
          {parents.map((c) => (
            <Fragment key={c.to}>
              <BreadcrumbItem>
                <BreadcrumbLink render={<Link to={c.to} />}>{c.label}</BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
            </Fragment>
          ))}
          <BreadcrumbItem>
            <BreadcrumbPage className="flex items-center gap-2 font-semibold">
              {live && <PingDot />}
              {title}
            </BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <div className="ml-auto flex items-center gap-2">
        {actions}
        <CommandMenuTrigger />
      </div>
    </header>
  );
}
