import { DotsThreeIcon, PencilSimpleIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import type { TimerEntry } from "@track/api/queries";
import { formatDuration } from "@track/core/pure";
import { intlTag } from "@track/shared/locales";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";
import { useEntryEditor } from "@/components/entry-editor";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api";
import { useErrorToast, useRefresh } from "@/lib/use-notify";

/** Row menu of the entries table: edit, or delete with an undo toast (it's a soft delete). */
export function EntryActions({ entry }: { entry: TimerEntry }) {
  const t = useTranslations("entries.actions");
  const editor = useEntryEditor();
  const ta = useTranslations("actions");
  const tag = intlTag(useLocale());
  const refresh = useRefresh();
  const failed = useErrorToast();

  const undo = async () => {
    try {
      const r = await api.entries.restore({ id: entry.id });
      toast.success(ta("entries.restored", { duration: formatDuration(r.durationMs, tag) }));
      refresh();
    } catch (e) {
      failed(e);
    }
  };
  const remove = useMutation({
    mutationFn: () => api.entries.delete({ id: entry.id }),
    onSuccess: (r) => {
      toast.success(ta("entries.deleted", { project: r.project, duration: formatDuration(r.durationMs, tag) }), {
        duration: 8000,
        action: { label: t("undo"), onClick: undo },
      });
      refresh();
    },
    onError: failed,
  });
  const pending = remove.isPending;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={t("menu")} disabled={pending} />}>
        <DotsThreeIcon weight="bold" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => editor.edit(entry)}>
          <PencilSimpleIcon /> {t("edit")}
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={() => remove.mutate()}>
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
