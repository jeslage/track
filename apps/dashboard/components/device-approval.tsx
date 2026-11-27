"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircleIcon, XCircleIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { answerDevice } from "@/lib/auth-client";
import { type DeviceCodeForm, deviceCodeForm } from "@/lib/schemas";

type State = { step: "ask" } | { step: "done"; approved: boolean } | { step: "error"; message: string };

/**
 * Where a `track login` ends: the terminal shows a code, the owner opens this page, types that code, and approves or
 * denies. Approving gives that machine a login of its own, which can be revoked on the devices page.
 */
export function DeviceApproval() {
  const [state, setState] = useState<State>({ step: "ask" });
  const form = useForm<DeviceCodeForm>({
    resolver: zodResolver(deviceCodeForm) as never,
    defaultValues: { code: "" },
  });

  async function answer(approve: boolean) {
    const parsed = deviceCodeForm.safeParse(form.getValues());
    if (!parsed.success) return void form.trigger();
    const result = await answerDevice(parsed.data.code, approve);
    setState(result.ok ? { step: "done", approved: approve } : { step: "error", message: result.error });
  }

  if (state.step === "done")
    return (
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {state.approved ? <CheckCircleIcon className="size-5 text-primary" /> : <XCircleIcon className="size-5" />}
            {state.approved ? "Approved" : "Denied"}
          </CardTitle>
          <CardDescription>
            {state.approved
              ? "Go back to your terminal: `track login` carries on by itself. You can close this tab."
              : "That login was denied. Nothing was shared."}
          </CardDescription>
        </CardHeader>
      </Card>
    );

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>Approve a login</CardTitle>
        <CardDescription>
          Type the code your terminal shows for the `track login` you just started. It is never filled in for you: a
          link from someone else could carry their code, and approving it would log their machine in as you.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Controller
          control={form.control}
          name="code"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="device-code">Code</FieldLabel>
              <Input
                id="device-code"
                className="font-mono tracking-widest uppercase"
                autoComplete="off"
                autoFocus
                aria-invalid={fieldState.invalid}
                {...field}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        {state.step === "error" && <p className="text-destructive text-sm">{state.message}</p>}
        <div className="flex gap-2">
          <Button onClick={() => answer(true)} disabled={form.formState.isSubmitting}>
            Approve
          </Button>
          <Button variant="outline" onClick={() => answer(false)} disabled={form.formState.isSubmitting}>
            Deny
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
