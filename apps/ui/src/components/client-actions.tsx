import { DotsThreeIcon, PencilSimpleIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { type EditableClient, useClientEditor } from "@/components/client-editor";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api";
import { useErrorToast, useRefresh } from "@/lib/use-notify";

/** Menu of a client: edit, or delete after a confirmation that says what happens to its projects. */
export function ClientActions({
  client,
  redirectAfterDelete,
  size = "icon-sm",
}: {
  client: EditableClient;
  redirectAfterDelete?: string;
  size?: "icon-sm" | "icon" | "icon-lg";
}) {
  const t = useTranslations("clients.actions");
  const editor = useClientEditor();
  const navigate = useNavigate();
  const ta = useTranslations("actions");
  const refresh = useRefresh();
  const failed = useErrorToast();
  const [confirming, setConfirming] = useState(false);
  const n = client.projects.length;

  const removal = useMutation({
    mutationFn: () => api.clients.delete({ id: client.id }),
    onSuccess: ({ projects }) => {
      toast.success(projects ? ta("clients.removedWithProjects", { count: projects }) : ta("clients.removed"));
      refresh();
      setConfirming(false);
      if (redirectAfterDelete) navigate({ to: redirectAfterDelete });
    },
    onError: failed,
  });
  const pending = removal.isPending;
  const remove = () => removal.mutate();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size={size} aria-label={t("actionsFor", { name: client.name })} />}
        >
          <DotsThreeIcon weight="bold" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => editor.edit(client)}>
            <PencilSimpleIcon /> {t("edit")}
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => setConfirming(true)}>
            <TrashIcon /> {t("delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteTitle", { name: client.name })}</AlertDialogTitle>
            <AlertDialogDescription>
              {n > 0 ? t("deleteWithProjects", { count: n }) : t("deleteEmpty")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={pending} onClick={remove}>
              {t("deleteClient")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function AddClientButton({ size = "sm" }: { size?: "sm" | "default" | "lg" }) {
  const t = useTranslations("clients.actions");
  const editor = useClientEditor();
  return (
    <Button size={size} onClick={editor.add}>
      <PlusIcon data-icon="inline-start" /> {t("add")}
    </Button>
  );
}
