"use client";

import { CheckIcon } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setThemeAction } from "@/lib/actions/preferences";
import { DEFAULT_THEME, type Palette, THEMES } from "@/lib/themes";
import { cn } from "@/lib/utils";

/** A small card painted with one palette's own colors, so a theme can be judged before choosing it. */
function Swatch({ p }: { p: Palette }) {
  return (
    <div
      className="flex h-16 items-end gap-1.5 rounded-md border p-2"
      style={{ background: p.background, borderColor: p.border }}
    >
      <div className="h-full w-5 rounded-sm" style={{ background: p.sidebar, border: `1px solid ${p.border}` }} />
      <div className="flex h-full flex-1 flex-col justify-between rounded-sm p-1" style={{ background: p.surface }}>
        <span className="h-1.5 w-8 rounded-full" style={{ background: p.foreground }} />
        <span className="flex gap-1">
          <span className="size-2 rounded-full" style={{ background: p.primary }} />
          {p.charts.slice(0, 4).map((c) => (
            <span key={c} className="size-2 rounded-full" style={{ background: c }} />
          ))}
        </span>
      </div>
    </div>
  );
}

/** Picks the color theme. It applies at once (the `data-theme` attribute) and is saved; a failure puts the old one back. */
export function ThemeForm({ current }: { current: string }) {
  const t = useTranslations("settings.theme");
  const router = useRouter();
  const [value, setValue] = useState(current);
  const [pending, start] = useTransition();

  function apply(id: string) {
    if (id === value) return;
    const before = value;
    const root = document.documentElement;
    const set = (v: string) =>
      v === DEFAULT_THEME ? root.removeAttribute("data-theme") : root.setAttribute("data-theme", v);
    setValue(id);
    set(id);
    start(async () => {
      const result = await setThemeAction({ theme: id });
      if (!result.ok) {
        setValue(before);
        set(before);
        toast.error(result.error);
        return;
      }
      toast.success(result.data.message);
      router.refresh();
    });
  }

  return (
    <fieldset className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" disabled={pending}>
      <legend className="sr-only">{t("title")}</legend>
      {THEMES.map((theme) => {
        const selected = theme.id === value;
        return (
          <label
            key={theme.id}
            className={cn(
              "block cursor-pointer space-y-2 rounded-lg border p-2 transition-colors hover:bg-muted has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
              selected && "border-primary ring-1 ring-primary",
            )}
          >
            <input
              type="radio"
              name="theme"
              value={theme.id}
              checked={selected}
              onChange={() => apply(theme.id)}
              className="sr-only"
            />
            {/* Light and dark side by side */}
            <div className="grid grid-cols-2 gap-1">
              <Swatch p={theme.light} />
              <Swatch p={theme.dark} />
            </div>
            <div className="flex items-center justify-between px-0.5 text-sm font-medium">
              {theme.name}
              {selected && <CheckIcon weight="bold" className="size-4" />}
            </div>
          </label>
        );
      })}
    </fieldset>
  );
}
