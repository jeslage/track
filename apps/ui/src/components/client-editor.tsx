import { CurrencyCircleDollarIcon, ListBulletsIcon, SlidersHorizontalIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { CURRENCIES, rateInput } from "@track/core/pure";
import { ApiError } from "@track/shared/api-error";
import { firstTabWithError, tabsWithErrors } from "@track/shared/form-tabs";
import { type ClientForm, clientForm } from "@track/shared/schemas";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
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
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { errorText, fieldErrorText } from "@/lib/error-text";
import { useRefresh } from "@/lib/use-notify";
import { useZodResolver } from "@/lib/use-zod-resolver";

const NO_CURRENCY = "__none__";

const TABS = ["general", "billing", "properties"] as const;
type Tab = (typeof TABS)[number];
const tabOf = (field: string): Tab | undefined =>
  ({
    name: "general",
    code: "general",
    color: "general",
    notes: "general",
    currency: "billing",
    rate: "billing",
    properties: "properties",
  })[field] as Tab | undefined;

type Palette = { colors: { name: string; hex: string }[]; suggested: string };

/** What the edit form needs from a client (`ClientNode` fits). */
export type EditableClient = {
  id: string;
  name: string;
  code: string | null;
  colorName: string | null;
  notes: string | null;
  currency: string | null;
  rateCents: number | null;
  properties: { key: string; value: string }[];
  projects: unknown[];
};

type Editor = { add: () => void; edit: (client: EditableClient) => void };

const EditorContext = createContext<Editor | null>(null);

export function useClientEditor(): Editor {
  const editor = useContext(EditorContext);
  if (!editor) throw new Error("useClientEditor needs <ClientEditorProvider>");
  return editor;
}

type Target = { mode: "add" } | { mode: "edit"; client: EditableClient };

/** One add/edit client dialog for the app (in the layout); buttons open it through `useClientEditor()`. */
export function ClientEditorProvider({ palette, children }: { palette: Palette; children: ReactNode }) {
  const [target, setTarget] = useState<(Target & { n: number }) | null>(null);
  const open = useCallback((t: Target) => setTarget((prev) => ({ ...t, n: (prev?.n ?? 0) + 1 })), []);
  const editor = useMemo<Editor>(
    () => ({ add: () => open({ mode: "add" }), edit: (client) => open({ mode: "edit", client }) }),
    [open],
  );
  return (
    <EditorContext.Provider value={editor}>
      {children}
      {target && <ClientDialog key={target.n} target={target} palette={palette} onClose={() => setTarget(null)} />}
    </EditorContext.Provider>
  );
}

function ClientDialog({ target, palette, onClose }: { target: Target; palette: Palette; onClose: () => void }) {
  const t = useTranslations("clients.editor");
  const edit = target.mode === "edit";
  const client = edit ? target.client : null;
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const refresh = useRefresh();
  const ta = useTranslations("actions");
  const te = useTranslations("errors");
  const tv = useTranslations("validation");
  const form = useForm<ClientForm>({
    resolver: useZodResolver(clientForm),
    defaultValues: {
      name: client?.name ?? "",
      code: client?.code ?? "",
      color: client?.colorName ?? palette.suggested,
      notes: client?.notes ?? "",
      currency: client?.currency ?? "",
      rate: rateInput(client?.rateCents),
      properties: client?.properties ?? [],
    },
  });
  // A form-level error (from the server) is about the last submit: drop it as soon as the user edits.
  useEffect(() => {
    const sub = form.watch(() => form.clearErrors("root"));
    return () => sub.unsubscribe();
  }, [form]);
  // The common ones, plus the client's own if it was set to something else (the CLI takes any ISO code).
  const currencyItems = useMemo(
    () => [
      { value: NO_CURRENCY, label: t("currencyNone") },
      ...(client?.currency && !CURRENCIES.some((c) => c.code === client.currency)
        ? [{ value: client.currency, label: client.currency }]
        : []),
      ...CURRENCIES.map((c) => ({ value: c.code, label: `${c.code} · ${c.name}` })),
    ],
    [client?.currency, t],
  );
  const code = form.watch("code");
  const codeChanged = edit && !!client?.code && code.trim().toUpperCase() !== client.code;

  const [tab, setTab] = useState<Tab>("general");
  const errorTabs = tabsWithErrors(Object.keys(form.formState.errors), tabOf);
  // A failed submit shows the first tab that has a problem, so the message is never on a hidden tab.
  const showFirstError = (fields: string[]) => {
    const first = firstTabWithError(TABS, fields, tabOf);
    if (first) setTab(first);
  };

  const save = useMutation({
    mutationFn: async (values: ClientForm) => {
      const r = client ? await api.clients.update({ ...values, id: client.id }) : await api.clients.create(values);
      return { ...r, message: ta(client ? "clients.updated" : "clients.added", { name: r.name }) };
    },
    onSuccess: (r) => {
      toast.success(r.message);
      refresh();
      // The page of a client lives at its code: follow a rename instead of landing on a 404.
      const old = client ? (client.code ?? client.id) : null;
      if (old && pathname.toLowerCase() === `/clients/${old}`.toLowerCase() && r.slug !== old)
        navigate({ to: "/clients/$slug", params: { slug: r.slug }, replace: true });
      onClose();
    },
    onError: (e) => {
      if (!(e instanceof ApiError)) throw e;
      const fields = e.fieldErrors ? fieldErrorText(tv, e.fieldErrors) : undefined;
      for (const [name, message] of Object.entries(fields ?? {}))
        if (name !== "id") form.setError(name as keyof ClientForm, { message });
      if (fields) showFirstError(Object.keys(fields));
      else form.setError("root", { message: errorText(te, e) });
    },
  });
  const pending = save.isPending;
  const onSubmit = (values: ClientForm) => save.mutate(values);

  return (
    <Drawer open onOpenChange={(o) => !o && onClose()} swipeDirection="right">
      <DrawerContent className="data-[swipe-axis=x]:sm:[--drawer-content-width:30rem]">
        <DrawerHeader className="border-b pb-4">
          <DrawerTitle>{edit ? t("editTitle") : t("addTitle")}</DrawerTitle>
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
                      <FieldLabel htmlFor="client-name">{t("name")}</FieldLabel>
                      <Input id="client-name" aria-invalid={fieldState.invalid} {...field} />
                      {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                    </Field>
                  )}
                />
                <Controller
                  control={form.control}
                  name="code"
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="client-code">{t("code")}</FieldLabel>
                      <Input
                        id="client-code"
                        className="not-placeholder-shown:uppercase"
                        placeholder={edit ? undefined : t("codePlaceholder")}
                        aria-invalid={fieldState.invalid}
                        {...field}
                      />
                      <FieldDescription>
                        {codeChanged && client && client.projects.length > 0
                          ? t("codeChangesKeys", {
                              count: client.projects.length,
                              example: `${code.trim().toUpperCase()}-1`,
                            })
                          : t("codeHint")}
                      </FieldDescription>
                      {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                    </Field>
                  )}
                />
                <Controller
                  control={form.control}
                  name="color"
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel>{t("color")}</FieldLabel>
                      <div className="flex flex-wrap gap-2">
                        {palette.colors.map((c) => (
                          <label key={c.name} title={c.name} className="relative cursor-pointer">
                            <input
                              type="radio"
                              name="client-color"
                              value={c.name}
                              checked={field.value === c.name}
                              onChange={() => field.onChange(c.name)}
                              className="peer sr-only"
                            />
                            <span
                              className="ring-offset-background peer-checked:ring-foreground peer-focus-visible:ring-ring block size-7 rounded-full ring-offset-2 peer-checked:ring-2 peer-focus-visible:ring-2"
                              style={{ backgroundColor: c.hex }}
                            />
                            <span className="sr-only">{c.name}</span>
                          </label>
                        ))}
                      </div>
                      {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                    </Field>
                  )}
                />
                <Controller
                  control={form.control}
                  name="notes"
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="client-notes">{t("notes")}</FieldLabel>
                      <RichTextField
                        id="client-notes"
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
                <div className="grid grid-cols-[11rem_1fr] gap-3">
                  <Controller
                    control={form.control}
                    name="currency"
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="client-currency">{t("currency")}</FieldLabel>
                        <Select
                          items={currencyItems}
                          value={field.value || NO_CURRENCY}
                          onValueChange={(v) => field.onChange(!v || v === NO_CURRENCY ? "" : v)}
                        >
                          <SelectTrigger id="client-currency" className="w-full" aria-invalid={fieldState.invalid}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {currencyItems.map((i) => (
                              <SelectItem key={i.value} value={i.value}>
                                {i.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                      </Field>
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="rate"
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="client-rate">{t("rate")}</FieldLabel>
                        <Input
                          id="client-rate"
                          inputMode="decimal"
                          placeholder={t("ratePlaceholder")}
                          aria-invalid={fieldState.invalid}
                          {...field}
                        />
                        {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                      </Field>
                    )}
                  />
                </div>
              </TabsContent>
              <TabsContent value="properties" keepMounted className="space-y-4 p-4">
                <PropertiesField
                  control={form.control}
                  idPrefix="client"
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
