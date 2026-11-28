"use client";

import { DotsThreeIcon, PencilSimpleIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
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
import { deleteClientAction } from "@/lib/actions/clients";

/** Menu of a client: edit, or delete after a confirmation that says what happens to its projects. */
export function ClientActions({
  client,
  redirectAfterDelete,
}: {
  client: EditableClient;
  redirectAfterDelete?: string;
}) {
  const editor = useClientEditor();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const n = client.projects.length;

  function remove() {
    startTransition(async () => {
      const result = await deleteClientAction({ id: client.id });
      if (!result.ok) return void toast.error(result.error);
      toast.success(result.data.message);
      setConfirming(false);
      if (redirectAfterDelete) router.push(redirectAfterDelete);
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${client.name}`} />}
        >
          <DotsThreeIcon weight="bold" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => editor.edit(client)}>
            <PencilSimpleIcon /> Edit
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => setConfirming(true)}>
            <TrashIcon /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {client.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {n > 0
                ? `Its ${n} project${n === 1 ? "" : "s"} and all tracked time stay, but without a client: the project keys change (e.g. INT-1).`
                : "The client has no projects."}{" "}
              People who worked for the client keep their access to those projects. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={pending} onClick={remove}>
              Delete client
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function AddClientButton() {
  const editor = useClientEditor();
  return (
    <Button size="sm" onClick={editor.add}>
      <PlusIcon data-icon="inline-start" /> Add client
    </Button>
  );
}
