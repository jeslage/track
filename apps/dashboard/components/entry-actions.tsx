"use client";

import { DotsThreeIcon, PencilSimpleIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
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
  const editor = useEntryEditor();
  const [pending, startTransition] = useTransition();

  function remove() {
    startTransition(async () => {
      const result = await deleteEntryAction({ id: entry.id });
      if (!result.ok) return void toast.error(result.error);
      toast.success(result.data.message, {
        duration: 8000,
        action: {
          label: "Undo",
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
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon-sm" aria-label="Entry actions" disabled={pending} />}
      >
        <DotsThreeIcon weight="bold" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => editor.edit(entry)}>
          <PencilSimpleIcon /> Edit
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={remove}>
          <TrashIcon /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** "Add entry" button; `project` (a key) preselects the project. */
export function AddEntryButton({ project }: { project?: string }) {
  const editor = useEntryEditor();
  return (
    <Button size="sm" onClick={() => editor.add(project)}>
      <PlusIcon data-icon="inline-start" /> Add entry
    </Button>
  );
}
