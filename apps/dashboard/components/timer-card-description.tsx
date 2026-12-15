"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { setTimerDescription } from "@/lib/actions/timer";

/** The running timer's note, edited in place: Enter or leaving the field saves, Escape puts the old one back. */
export function TimerCardDescription({ id, description }: { id: string; description: string }) {
  const t = useTranslations("timer.card");
  const [value, setValue] = useState(description);
  const [pending, startTransition] = useTransition();

  // A change from elsewhere (the CLI, the menu bar) arrives as a new prop.
  useEffect(() => setValue(description), [description]);

  function save() {
    if (value.trim() === description) return;
    startTransition(async () => {
      const result = await setTimerDescription({ id, description: value });
      if (!result.ok) {
        toast.error(result.error);
        setValue(description);
      }
    });
  }

  return (
    <Input
      className="hover:border-input focus-visible:border-ring h-8 border-transparent bg-transparent px-0 shadow-none hover:px-2.5 focus-visible:px-2.5 dark:bg-transparent"
      aria-label={t("noteLabel")}
      placeholder={t("notePlaceholder")}
      value={value}
      maxLength={500}
      disabled={pending}
      onChange={(e) => setValue(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          setValue(description);
          e.currentTarget.blur();
        }
      }}
    />
  );
}
