"use client";

import { Archive, ArrowsMerge, ArrowUUpLeft, DotsThree, PencilSimple, Plus, Trash } from "@phosphor-icons/react";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { type EditableProject, useProjectEditor } from "@/components/project-editor";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { archiveProjectAction, deleteProjectAction, mergeProjectAction } from "@/lib/actions/projects";
import { DELETE_PROJECT_PHRASE, isDeleteProjectPhrase } from "@/lib/schemas";

/** `tracked` is the formatted total time (e.g. "12h 30m"), shown when deleting a project with entries. */
export type ManagedProject = EditableProject & { archived: boolean; entries: number; tracked?: string };

/**
 * Menu of a project: edit, archive or restore, delete. A project with entries is deleted from a dialog that
 * offers merging it into another project (keeps the time) or deleting it with its entries (typed confirmation).
 * On the project's own page, pass `redirectAfter` (e.g. "/projects") for where to go once it's gone.
 */
export function ProjectActions({ project, redirectAfter }: { project: ManagedProject; redirectAfter?: string }) {
  const editor = useProjectEditor();
  const router = useRouter();
  const pathname = usePathname();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [typed, setTyped] = useState("");
  const [deleteError, setDeleteError] = useState<string>();
  const [into, setInto] = useState("");
  const [mergeError, setMergeError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const targets = editor.targets
    .filter((t) => t.id !== project.id)
    .map((t) => ({ value: t.id, label: `${t.key} ${t.name}` }));
  const hasEntries = project.entries > 0;
  const onOwnPage = pathname.toLowerCase() === `/projects/${project.key}`.toLowerCase();

  function archive() {
    startTransition(async () => {
      const result = await archiveProjectAction({ id: project.id, archived: !project.archived });
      if (result.ok) toast.success(result.data.message);
      else toast.error(result.error);
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await deleteProjectAction({ id: project.id, withEntries: hasEntries, confirm: typed });
      if (!result.ok) return void setDeleteError(result.fieldErrors?.confirm ?? result.error);
      toast.success(result.data.message);
      setConfirmingDelete(false);
      if (redirectAfter && onOwnPage) router.push(redirectAfter);
    });
  }

  function merge() {
    startTransition(async () => {
      const result = await mergeProjectAction({ from: project.id, into });
      if (!result.ok) return void setMergeError(result.fieldErrors?.into ?? result.error);
      toast.success(result.data.message);
      setConfirmingDelete(false);
      if (onOwnPage) router.replace(`/projects/${result.data.key}`);
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${project.key}`} />}
        >
          <DotsThree weight="bold" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => editor.edit(project)}>
            <PencilSimple /> Edit
          </DropdownMenuItem>
          <DropdownMenuItem onClick={archive}>
            {project.archived ? <ArrowUUpLeft /> : <Archive />} {project.archived ? "Restore" : "Archive"}
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onClick={() => {
              setTyped("");
              setDeleteError(undefined);
              setInto("");
              setMergeError(undefined);
              setConfirmingDelete(true);
            }}
          >
            <Trash /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {hasEntries ? (
        <Dialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                Delete {project.key} {project.name}?
              </DialogTitle>
              <DialogDescription>
                It has {project.entries} {project.entries === 1 ? "entry" : "entries"}
                {project.tracked ? ` (${project.tracked} tracked)` : ""}. Keep the time by merging the project into
                another one, or delete it together with its entries.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-2">
              <Field data-invalid={!!mergeError}>
                <FieldLabel htmlFor="merge-into">Merge into another project</FieldLabel>
                <div className="flex gap-2">
                  <Select
                    items={targets}
                    value={into}
                    onValueChange={(v) => {
                      setInto(v ?? "");
                      setMergeError(undefined);
                    }}
                  >
                    <SelectTrigger id="merge-into" className="w-full" aria-invalid={!!mergeError}>
                      <SelectValue placeholder="Choose a project" />
                    </SelectTrigger>
                    <SelectContent>
                      {targets.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button variant="secondary" disabled={pending || !into} onClick={merge}>
                    <ArrowsMerge data-icon="inline-start" /> Merge
                  </Button>
                </div>
                <FieldDescription>Moves the entries and directory links, then removes {project.name}.</FieldDescription>
                {mergeError && <FieldError errors={[{ message: mergeError }]} />}
              </Field>
            </div>

            <Separator />

            <form
              className="space-y-3"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                if (isDeleteProjectPhrase(typed)) remove();
              }}
            >
              <Field data-invalid={!!deleteError}>
                <FieldLabel htmlFor="delete-confirm">
                  Or delete everything: type <span className="font-mono">{DELETE_PROJECT_PHRASE}</span>
                </FieldLabel>
                <Input
                  id="delete-confirm"
                  autoComplete="off"
                  value={typed}
                  aria-invalid={!!deleteError}
                  onChange={(e) => {
                    setTyped(e.target.value);
                    setDeleteError(undefined);
                  }}
                />
                {deleteError && <FieldError errors={[{ message: deleteError }]} />}
              </Field>
              <DialogFooter>
                <Button type="submit" variant="destructive" disabled={pending || !isDeleteProjectPhrase(typed)}>
                  Delete project and {project.entries} {project.entries === 1 ? "entry" : "entries"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      ) : (
        <AlertDialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Delete {project.key} {project.name}?
              </AlertDialogTitle>
              <AlertDialogDescription>The project has no entries. This can't be undone.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" disabled={pending} onClick={remove}>
                Delete project
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}

/** "Add project" button; `clientId` preselects the client. */
export function AddProjectButton({ clientId }: { clientId?: string }) {
  const editor = useProjectEditor();
  return (
    <Button variant="outline" size="sm" onClick={() => editor.add(clientId)}>
      <Plus data-icon="inline-start" /> Add project
    </Button>
  );
}
