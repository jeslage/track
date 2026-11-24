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
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { archiveProjectAction, deleteProjectAction, mergeProjectAction } from "@/lib/actions/projects";

export type ManagedProject = EditableProject & { archived: boolean; entries: number };

/**
 * Menu of a project: edit, archive or restore, merge into another project, delete (only without entries).
 * On the project's own page, pass `redirectAfter` (e.g. "/projects") for where to go once it's gone.
 */
export function ProjectActions({ project, redirectAfter }: { project: ManagedProject; redirectAfter?: string }) {
  const editor = useProjectEditor();
  const router = useRouter();
  const pathname = usePathname();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [merging, setMerging] = useState(false);
  const [into, setInto] = useState("");
  const [mergeError, setMergeError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const targets = editor.targets
    .filter((t) => t.id !== project.id)
    .map((t) => ({ value: t.id, label: `${t.key} ${t.name}` }));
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
      const result = await deleteProjectAction({ id: project.id });
      if (!result.ok) return void toast.error(result.error);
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
      setMerging(false);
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
            onClick={() => {
              setInto("");
              setMergeError(undefined);
              setMerging(true);
            }}
          >
            <ArrowsMerge /> Merge into…
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            disabled={project.entries > 0}
            title={project.entries > 0 ? "Has entries: archive or merge it instead" : undefined}
            onClick={() => setConfirmingDelete(true)}
          >
            <Trash /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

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

      <Dialog open={merging} onOpenChange={setMerging}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Merge {project.key} {project.name}
            </DialogTitle>
            <DialogDescription>
              Moves its {project.entries} {project.entries === 1 ? "entry" : "entries"} and directory links into the
              project you pick, then removes {project.name}. This can't be undone.
            </DialogDescription>
          </DialogHeader>
          <Field data-invalid={!!mergeError}>
            <FieldLabel htmlFor="merge-into">Merge into</FieldLabel>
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
            {mergeError && <FieldError errors={[{ message: mergeError }]} />}
          </Field>
          <DialogFooter>
            <Button variant="destructive" disabled={pending || !into} onClick={merge}>
              Merge
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
