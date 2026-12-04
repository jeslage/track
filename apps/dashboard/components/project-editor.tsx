"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { rateInput } from "@track/core/pure";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { PropertiesField } from "@/components/properties-field";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { createProjectAction, updateProjectAction } from "@/lib/actions/projects";
import type { ClientChoice, MergeTarget } from "@/lib/data";
import { hoursInput, plannedHint } from "@/lib/hours";
import { type ProjectForm, projectForm } from "@/lib/schemas";

/** What the edit form needs from a project (`ProjectRow` fits). */
export type EditableProject = {
  id: string;
  key: string;
  name: string;
  clientId: string | null;
  plannedMinutes: number | null;
  rateCents: number | null;
  billable: boolean;
  properties: { key: string; value: string }[];
};

type Editor = {
  /** `clientId` preselects the client. */
  add: (clientId?: string) => void;
  edit: (project: EditableProject) => void;
  /** Every project, for "merge into". */
  targets: MergeTarget[];
};

const EditorContext = createContext<Editor | null>(null);

export function useProjectEditor(): Editor {
  const editor = useContext(EditorContext);
  if (!editor) throw new Error("useProjectEditor needs <ProjectEditorProvider>");
  return editor;
}

type Target = { mode: "add"; clientId?: string } | { mode: "edit"; project: EditableProject };

/** `Select` can't hold an empty value, so "no client" travels as this and becomes "" in the form. */
const NONE = "__none__";

/** One add/edit project dialog for the app (in the layout); buttons open it through `useProjectEditor()`. */
export function ProjectEditorProvider({
  clients,
  allowNoClient,
  targets,
  hoursPerDay,
  children,
}: {
  clients: ClientChoice[];
  /** The organization-wide right to create projects: only then may a project have no client. */
  allowNoClient: boolean;
  targets: MergeTarget[];
  /** Working day length, to turn planned days into hours. */
  hoursPerDay: number;
  children: ReactNode;
}) {
  const [target, setTarget] = useState<(Target & { n: number }) | null>(null);
  const open = useCallback((t: Target) => setTarget((prev) => ({ ...t, n: (prev?.n ?? 0) + 1 })), []);
  const editor = useMemo<Editor>(
    () => ({
      add: (clientId) => open({ mode: "add", clientId }),
      edit: (project) => open({ mode: "edit", project }),
      targets,
    }),
    [open, targets],
  );
  return (
    <EditorContext.Provider value={editor}>
      {children}
      {target && (
        <ProjectDialog
          key={target.n}
          target={target}
          clients={clients}
          allowNoClient={allowNoClient}
          hoursPerDay={hoursPerDay}
          onClose={() => setTarget(null)}
        />
      )}
    </EditorContext.Provider>
  );
}

function ProjectDialog({
  target,
  clients,
  allowNoClient,
  hoursPerDay,
  onClose,
}: {
  target: Target;
  clients: ClientChoice[];
  allowNoClient: boolean;
  hoursPerDay: number;
  onClose: () => void;
}) {
  const edit = target.mode === "edit";
  const project = edit ? target.project : null;
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const form = useForm<ProjectForm>({
    resolver: zodResolver(projectForm),
    defaultValues: {
      name: project?.name ?? "",
      client: project
        ? (project.clientId ?? "")
        : target.mode === "add"
          ? (target.clientId ?? (allowNoClient ? "" : (clients.find((c) => c.canCreate)?.id ?? "")))
          : "",
      planned: hoursInput(project?.plannedMinutes),
      rate: rateInput(project?.rateCents),
      billable: project?.billable ?? true,
      properties: project?.properties ?? [],
    },
  });
  // A form-level error (from the server) is about the last submit: drop it as soon as the user edits.
  useEffect(() => {
    const sub = form.watch(() => form.clearErrors("root"));
    return () => sub.unsubscribe();
  }, [form]);
  const client = form.watch("client");
  // Only clients the person may create under (the one a project is already under stays, so editing it still shows it).
  const items = [
    ...(allowNoClient || (edit && !project?.clientId) ? [{ value: NONE, label: "No client" }] : []),
    ...clients
      .filter((c) => c.canCreate || (edit && c.id === project?.clientId))
      .map((c) => ({ value: c.id, label: c.code ? `${c.name} (${c.code})` : c.name })),
  ];
  const clientChanged = edit && client !== (project?.clientId ?? "");

  function onSubmit(values: ProjectForm) {
    startTransition(async () => {
      const result = await (project ? updateProjectAction({ ...values, id: project.id }) : createProjectAction(values));
      if (result.ok) {
        toast.success(result.data.message);
        // A project's page lives at its key, which changes with its client: follow it instead of landing on a 404.
        if (
          project &&
          pathname.toLowerCase() === `/projects/${project.key}`.toLowerCase() &&
          result.data.key !== project.key
        )
          router.replace(`/projects/${result.data.key}`);
        onClose();
        return;
      }
      for (const [name, message] of Object.entries(result.fieldErrors ?? {}))
        if (name !== "id") form.setError(name as keyof ProjectForm, { message });
      if (!result.fieldErrors) form.setError("root", { message: result.error });
    });
  }

  return (
    <Drawer open onOpenChange={(o) => !o && onClose()} swipeDirection="right">
      <DrawerContent className="data-[swipe-axis=x]:sm:[--drawer-content-width:30rem]">
        <DrawerHeader className="border-b pb-4">
          <DrawerTitle>{edit ? `Edit ${project?.key}` : "Add project"}</DrawerTitle>
          <DrawerDescription>
            {edit ? "Rename the project or change its client." : "A project's key comes from its client, e.g. MA-1."}
          </DrawerDescription>
        </DrawerHeader>
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col" noValidate>
          <ScrollArea className="min-h-0 flex-1">
            <div className="space-y-4 p-4">
              <Controller
                control={form.control}
                name="name"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="project-name">Name</FieldLabel>
                    <Input id="project-name" aria-invalid={fieldState.invalid} {...field} />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="client"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="project-client">Client</FieldLabel>
                    <Select
                      items={items}
                      value={field.value || NONE}
                      onValueChange={(v) => field.onChange(!v || v === NONE ? "" : v)}
                    >
                      <SelectTrigger id="project-client" className="w-full" aria-invalid={fieldState.invalid}>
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
                    {clientChanged && (
                      <FieldDescription>Moving to another client gives the project a new key.</FieldDescription>
                    )}
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="planned"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="project-planned">Planned time</FieldLabel>
                    <Input
                      id="project-planned"
                      inputMode="decimal"
                      placeholder="e.g. 40h or 5d"
                      aria-invalid={fieldState.invalid}
                      {...field}
                    />
                    <FieldDescription>
                      {plannedHint(field.value, hoursPerDay) ??
                        `Optional budget in hours (40, 7:30) or working days (5d, 2d 4h); a day is ${hoursPerDay}h.`}
                    </FieldDescription>
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="rate"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="project-rate">Hourly rate</FieldLabel>
                    <Input
                      id="project-rate"
                      inputMode="decimal"
                      placeholder="Optional, e.g. 120"
                      aria-invalid={fieldState.invalid}
                      {...field}
                    />
                    <FieldDescription>
                      Overrides the client's rate, in the client's currency. Empty uses the client's rate.
                    </FieldDescription>
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="billable"
                render={({ field }) => (
                  <Field orientation="horizontal">
                    <Switch id="project-billable" checked={field.value} onCheckedChange={field.onChange} />
                    <FieldLabel htmlFor="project-billable">Billable</FieldLabel>
                  </Field>
                )}
              />
              <PropertiesField
                control={form.control}
                idPrefix="project"
                error={form.formState.errors.properties?.root?.message ?? form.formState.errors.properties?.message}
              />
              {form.formState.errors.root && <FieldError errors={[form.formState.errors.root]} />}
            </div>
          </ScrollArea>
          <DrawerFooter className="border-t pt-4">
            <Button type="submit" disabled={pending}>
              {edit ? "Save" : "Add"}
            </Button>
          </DrawerFooter>
        </form>
      </DrawerContent>
    </Drawer>
  );
}
