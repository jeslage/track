"use client";

import {
  ArchiveIcon,
  ArrowsMergeIcon,
  ArrowUUpLeftIcon,
  DotsThreeIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { DELETE_PROJECT_PHRASE, isDeleteProjectPhrase } from "@track/core/pure";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ProjectChoiceLabel } from "@/components/choice-label";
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
import { archiveProjectAction, deleteProjectAction } from "@/lib/actions/projects";

/** `tracked` is the formatted total time (e.g. "12h 30m"), shown when deleting a project with entries. */
/** `Select` can't hold an empty value, so "move nowhere" travels as this and becomes "" in state. */
const KEEP_NONE = "__none__";

export type ManagedProject = EditableProject & {
  archived: boolean;
  entries: number;
  tracked?: string;
  /** What this person may do; menu items they can't use are left out. */
  canEdit?: boolean;
  canDelete?: boolean;
  canAssign?: boolean;
};

/**
 * Menu of a project: edit, archive or restore, delete. Deleting a project with entries first asks where its
 * entries should go: into another project (nothing is lost) or nowhere, which deletes them too and needs the typed
 * phrase.
 * On the project's own page, pass `redirectAfter` (e.g. "/projects") for where to go once it's gone.
 */
export function ProjectActions({
  project,
  redirectAfter,
  size = "icon-sm",
}: {
  project: ManagedProject;
  redirectAfter?: string;
  size?: "icon-sm" | "icon" | "icon-lg";
}) {
  const t = useTranslations("projects.actions");
  const editor = useProjectEditor();
  const router = useRouter();
  const pathname = usePathname();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [typed, setTyped] = useState("");
  const [deleteError, setDeleteError] = useState<string>();
  /** Project id the entries move to; empty deletes them with the project. */
  const [into, setInto] = useState("");
  const [pending, startTransition] = useTransition();
  const targets = editor.targets
    .filter((t) => t.id !== project.id)
    .map((t) => ({
      value: t.id,
      key: t.key,
      text: `${t.key} ${t.name}`,
      label: <ProjectChoiceLabel projectKey={t.key} name={t.name} color={t.color} />,
    }));
  const hasEntries = project.entries > 0;

  const items = [{ value: KEEP_NONE, label: t("nowhere") }, ...targets];

  const target = targets.find((t) => t.value === into);
  const onOwnPage = pathname.toLowerCase() === `/projects/${project.key}`.toLowerCase();

  function archive() {
    startTransition(async () => {
      const result = await archiveProjectAction({
        id: project.id,
        archived: !project.archived,
      });
      if (result.ok) toast.success(result.data.message);
      else toast.error(result.error);
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await deleteProjectAction({
        id: project.id,
        mergeInto: into,
        confirm: typed,
      });
      if (!result.ok) return void setDeleteError(result.error);
      toast.success(result.data.message);
      setConfirmingDelete(false);
      if (!onOwnPage) return;
      if (result.data.mergedInto) router.replace(`/projects/${result.data.mergedInto}`);
      else if (redirectAfter) router.push(redirectAfter);
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size={size} aria-label={t("actionsFor", { key: project.key })} />}
        >
          <DotsThreeIcon weight="bold" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {project.canEdit !== false && (
            <>
              <DropdownMenuItem onClick={() => editor.edit(project)}>
                <PencilSimpleIcon /> {t("edit")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={archive}>
                {project.archived ? <ArrowUUpLeftIcon /> : <ArchiveIcon />}{" "}
                {project.archived ? t("restore") : t("archive")}
              </DropdownMenuItem>
            </>
          )}
          {project.canDelete !== false && (
            <DropdownMenuItem
              variant="destructive"
              onClick={() => {
                setTyped("");
                setDeleteError(undefined);
                setInto("");
                setConfirmingDelete(true);
              }}
            >
              <TrashIcon /> {t("delete")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {hasEntries ? (
        <Dialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("deleteTitle", { key: project.key, name: project.name })}</DialogTitle>
              <DialogDescription>
                {project.tracked
                  ? t("hasEntriesTracked", { count: project.entries, tracked: project.tracked })
                  : t("hasEntries", { count: project.entries })}
              </DialogDescription>
            </DialogHeader>
            <form
              className="space-y-4"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                if (into || isDeleteProjectPhrase(typed)) remove();
              }}
            >
              <Field>
                <FieldLabel htmlFor="move-entries-to">{t("mergeEntriesTo")}</FieldLabel>
                <Select
                  items={items}
                  value={into || KEEP_NONE}
                  onValueChange={(v) => {
                    setInto(!v || v === KEEP_NONE ? "" : v);
                    setDeleteError(undefined);
                  }}
                >
                  <SelectTrigger id="move-entries-to" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {items.map((i) => (
                      <SelectItem key={i.value} value={i.value}>
                        {i.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldDescription>
                  {target
                    ? t("mergeDescription", { count: project.entries, target: target.text, name: project.name })
                    : t("deleteWithEntriesDescription", { count: project.entries, name: project.name })}
                </FieldDescription>
              </Field>
              {!into && (
                <Field data-invalid={!!deleteError}>
                  <FieldLabel htmlFor="delete-confirm">
                    {t.rich("typeToConfirm", {
                      phrase: DELETE_PROJECT_PHRASE,
                      code: (chunks) => <span className="font-mono border px-1 rounded-md">{chunks}</span>,
                    })}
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
                </Field>
              )}
              {deleteError && <FieldError errors={[{ message: deleteError }]} />}
              <DialogFooter>
                <Button
                  type="submit"
                  variant="destructive"
                  disabled={pending || (into ? false : !isDeleteProjectPhrase(typed))}
                >
                  {target ? (
                    <>
                      <ArrowsMergeIcon data-icon="inline-start" /> {t("mergeAndDelete", { key: target.key })}
                    </>
                  ) : (
                    t("deleteProjectAndEntries", { count: project.entries })
                  )}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      ) : (
        <AlertDialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("deleteTitle", { key: project.key, name: project.name })}</AlertDialogTitle>
              <AlertDialogDescription>{t("noEntriesDescription")}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
              <AlertDialogAction variant="destructive" disabled={pending} onClick={remove}>
                {t("deleteProject")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}

/** "Add project" button; `clientId` preselects the client. */
export function AddProjectButton({
  clientId,
  size = "default",
}: {
  clientId?: string;
  size?: "sm" | "default" | "lg";
}) {
  const t = useTranslations("projects.actions");
  const editor = useProjectEditor();
  return (
    <Button size={size} onClick={() => editor.add(clientId)}>
      <PlusIcon data-icon="inline-start" /> {t("add")}
    </Button>
  );
}
