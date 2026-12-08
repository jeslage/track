"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { cn } from "@/lib/utils";

/** Long notes start collapsed to a few lines, with a fade and a toggle. */
export function ExpandableNotes({ children }: { children: ReactNode }) {
  const t = useTranslations("entries.notes");
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-1">
      <div className={cn("relative", !open && "max-h-28 overflow-hidden")}>
        {children}
        {!open && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-background to-transparent" />
        )}
      </div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="text-muted-foreground text-xs underline underline-offset-2 hover:text-foreground"
      >
        {open ? t("showLess") : t("showMore")}
      </button>
    </div>
  );
}
