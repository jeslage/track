import { CurrencyCircleDollarIcon, ListBulletsIcon, SlidersHorizontalIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import type { ClientChoice, MergeTarget } from "@track/api/queries";
import { rateInput } from "@track/core/pure";
import { ApiError } from "@track/shared/api-error";
import { firstTabWithError, tabsWithErrors } from "@track/shared/form-tabs";
import { hoursInput, plannedHint } from "@track/shared/hours";
import { type ProjectForm, projectForm } from "@track/shared/schemas";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { ClientChoiceLabel } from "@/components/choice-label";
import { LineTabsList, LineTabsTrigger } from "@/components/line-tabs";
import { PropertiesField } from "@/components/properties-field";
import { RichTextField } from "@/components/rich-text-field";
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
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { errorText, fieldErrorText } from "@/lib/error-text";
import { useRefresh } from "@/lib/use-notify";
import { useZodResolver } from "@/lib/use-zod-resolver";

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
  notes: string | null;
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

const TABS = ["general", "billing", "properties"] as const;
type Tab = (typeof TABS)[number];
const tabOf = (field: string): Tab | undefined =>
  ({
    name: "general",
    client: "general",
    notes: "general",
    planned: "billing",
    rate: "billing",
    billable: "billing",
    properties: "properties",
  })[field] as Tab | undefined;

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
  const t = useTranslations("projects.editor");
  const edit = target.mode === "edit";
  const project = edit ? target.project : null;
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const refresh = useRefresh();
  const ta = useTranslations("actions");
  const te = useTranslations("errors");
  const tv = useTranslations("validation");
  const form = useForm<ProjectForm>({
    resolver: useZodResolver(projectForm),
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
      notes: project?.notes ?? "",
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
    ...(allowNoClient || (edit && !project?.clientId) ? [{ value: NONE, label: t("noClient") }] : []),
    ...clients
      .filter((c) => c.canCreate || (edit && c.id === project?.clientId))
      .map((c) => ({
        value: c.id,
        label: <ClientChoiceLabel name={c.name} color={c.color} suffix={c.code ? `(${c.code})` : undefined} />,
      })),
  ];
  const clientChanged = edit && client !== (project?.clientId ?? "");

  const [tab, setTab] = useState<Tab>("general");
  const errorTabs = tabsWithErrors(Object.keys(form.formState.errors), tabOf);
  // A failed submit shows the first tab that has a problem, so the message is never on a hidden tab.
  const showFirstError = (fields: string[]) => {
    const first = firstTabWithError(TABS, fields, tabOf);
    if (first) setTab(first);
  };

  const save = useMutation({
    mutationFn: async (values: ProjectForm) => {
      const r = project ? await api.projects.update({ ...values, id: project.id }) : await api.projects.create(values);
      return { ...r, message: ta(project ? "projects.updated" : "projects.added", { key: r.key, name: r.name }) };
    },
    onSuccess: (r) => {
      toast.success(r.message);
      refresh();
      // A project's page lives at its key, which changes with its client: follow it instead of landing on a 404.
      if (project && pathname.toLowerCase() === `/projects/${project.key}`.toLowerCase() && r.key !== project.key)
        navigate({ to: "/projects/$key", params: { key: r.key }, replace: true });
      onClose();
    },
    onError: (e) => {
      if (!(e instanceof ApiError)) throw e;
      const fields = e.fieldErrors ? fieldErrorText(tv, e.fieldErrors) : undefined;
      for (const [name, message] of Object.entries(fields ?? {}))
        if (name !== "id") form.setError(name as keyof ProjectForm, { message });
      if (fields) showFirstError(Object.keys(fields));
      else form.setError("root", { message: errorText(te, e) });
    },
  });
  const pending = save.isPending;
  const onSubmit = (values: ProjectForm) => save.mutate(values);

  return (
    <Drawer open onOpenChange={(o) => !o && onClose()} swipeDirection="right">
      <DrawerContent className="data-[swipe-axis=x]:sm:[--drawer-content-width:30rem]">
        <DrawerHeader className="border-b pb-4">
          <DrawerTitle>{edit ? t("editTitle", { key: project?.key ?? "" }) : t("addTitle")}</DrawerTitle>
          <DrawerDescription>{edit ? t("editDescription") : t("addDescription")}</DrawerDescription>
        </DrawerHeader>
        <form
          onSubmit={form.handleSubmit(onSubmit, (errors) => showFirstError(Object.keys(errors)))}
          className="flex min-h-0 flex-1 flex-col"
          noValidate
        >
          <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="min-h-0 flex-1 gap-0">
            <div className="px-4 pt-1">
              <LineTabsList>
                <LineTabsTrigger value="general">
                  <SlidersHorizontalIcon />
                  {t("tabs.general")}
                  {errorTabs.has("general") && (
                    <span className="size-1.5 rounded-full bg-destructive" role="img" aria-label={t("hasErrors")} />
                  )}
                </LineTabsTrigger>
                <LineTabsTrigger value="billing">
                  <CurrencyCircleDollarIcon />
                  {t("tabs.billing")}
                  {errorTabs.has("billing") && (
                    <span className="size-1.5 rounded-full bg-destructive" role="img" aria-label={t("hasErrors")} />
                  )}
                </LineTabsTrigger>
                <LineTabsTrigger value="properties">
                  <ListBulletsIcon />
                  {t("tabs.properties")}
                  {errorTabs.has("properties") && (
                    <span className="size-1.5 rounded-full bg-destructive" role="img" aria-label={t("hasErrors")} />
                  )}
                </LineTabsTrigger>
              </LineTabsList>
            </div>
            <ScrollArea className="min-h-0 flex-1">
              <TabsContent value="general" keepMounted className="space-y-4 p-4">
                <Controller
                  control={form.control}
                  name="name"
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="project-name">{t("name")}</FieldLabel>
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
                      <FieldLabel htmlFor="project-client">{t("client")}</FieldLabel>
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
                      {clientChanged && <FieldDescription>{t("movingClient")}</FieldDescription>}
                      {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                    </Field>
                  )}
                />
                <Controller
                  control={form.control}
                  name="notes"
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="project-notes">{t("notes")}</FieldLabel>
                      <RichTextField
                        id="project-notes"
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        invalid={fieldState.invalid}
                      />
                      {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                    </Field>
                  )}
                />
              </TabsContent>
              <TabsContent value="billing" keepMounted className="space-y-4 p-4">
                <Controller
                  control={form.control}
                  name="planned"
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="project-planned">{t("planned")}</FieldLabel>
                      <Input
                        id="project-planned"
                        inputMode="decimal"
                        placeholder={t("plannedPlaceholder")}
                        aria-invalid={fieldState.invalid}
                        {...field}
                      />
                      <FieldDescription>
                        {plannedHint(field.value, hoursPerDay) ?? t("plannedHint", { hours: hoursPerDay })}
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
                      <FieldLabel htmlFor="project-rate">{t("rate")}</FieldLabel>
                      <Input
                        id="project-rate"
                        inputMode="decimal"
                        placeholder={t("ratePlaceholder")}
                        aria-invalid={fieldState.invalid}
                        {...field}
                      />
                      <FieldDescription>{t("rateHint")}</FieldDescription>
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
                      <FieldLabel htmlFor="project-billable">{t("billable")}</FieldLabel>
                    </Field>
                  )}
                />
              </TabsContent>
              <TabsContent value="properties" keepMounted className="space-y-4 p-4">
                <PropertiesField
                  control={form.control}
                  idPrefix="project"
                  error={form.formState.errors.properties?.root?.message ?? form.formState.errors.properties?.message}
                />
              </TabsContent>
            </ScrollArea>
          </Tabs>
          {form.formState.errors.root && (
            <div className="px-4 pb-4">
              <FieldError errors={[form.formState.errors.root]} />
            </div>
          )}
          <DrawerFooter className="border-t pt-4">
            <Button type="submit" disabled={pending}>
              {edit ? t("save") : t("add")}
            </Button>
          </DrawerFooter>
        </form>
      </DrawerContent>
    </Drawer>
  );
}
