"use client";

import type { ComponentProps } from "react";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

/**
 * The one tab style of the app: an underline in the primary color on a hairline. Used by the page tabs (`RouteTabs`)
 * and by the tabbed dialogs, so they all look alike. Pass these to `Tabs` from `ui/tabs`.
 */
export function LineTabsList({ className, ...props }: ComponentProps<typeof TabsList>) {
  return (
    <TabsList
      variant="line"
      className={cn(
        "h-auto w-full justify-start gap-2 overflow-x-auto p-0 shadow-[inset_0_-2px_0_var(--border)] group-data-horizontal/tabs:h-auto",
        className,
      )}
      {...props}
    />
  );
}

export function LineTabsTrigger({ className, children, ...props }: ComponentProps<typeof TabsTrigger>) {
  return (
    <TabsTrigger
      className={cn(
        "group/trigger h-10 flex-none rounded-none px-0 data-active:text-primary! dark:data-active:text-primary! after:bg-primary! group-data-horizontal/tabs:after:-bottom-px group-data-horizontal/tabs:after:h-0.5",
        className,
      )}
      {...props}
    >
      <span className="inline-flex items-center gap-2 rounded-md px-1.5 py-1 transition-colors group-hover/trigger:bg-muted">
        {children}
      </span>
    </TabsTrigger>
  );
}
