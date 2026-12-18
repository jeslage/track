"use client";

import { DotsThreeIcon, PencilSimpleIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { useEntryEditor } from "@/components/entry-editor";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { deleteEntryAction, restoreEntryAction } from "@/lib/actions/entries";
import type { TimerEntry } from "@/lib/data";

/** Row menu of the entries table: edit, or delete with an undo toast (it's a soft delete). */
export function EntryActions({ entry }: { entry: TimerEntry }) {
  const t = useTranslations("entries.actions");
  const editor = useEntryEditor();
  const [pending, startTransition] = useTransition();

  function remove() {
    startTransition(async () => {
      const result = await deleteEntryAction({ id: entry.id });
      if (!result.ok) return void toast.error(result.error);
      toast.success(result.data.message, {
        duration: 8000,
        action: {
          label: t("undo"),
          onClick: async () => {
            const undone = await restoreEntryAction({ id: entry.id });
            if (undone.ok) toast.success(undone.data.message);
            else toast.error(undone.error);
          },
        },
      });
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={t("menu")} disabled={pending} />}>
        <DotsThreeIcon weight="bold" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => editor.edit(entry)}>
          <PencilSimpleIcon /> {t("edit")}
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={remove}>
          <TrashIcon /> {t("delete")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** "Add entry" button; `project` (a key) preselects the project, `size` defaults to large. */
export function AddEntryButton({ project, size = "lg" }: { project?: string; size?: "default" | "lg" }) {
  const t = useTranslations("entries.actions");
  const editor = useEntryEditor();
  return (
    <Button size={size} onClick={() => editor.add(project)}>
      <PlusIcon data-icon="inline-start" /> {t("add")}
    </Button>
  );
}
