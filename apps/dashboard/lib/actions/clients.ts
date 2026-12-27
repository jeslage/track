"use server";

import * as clients from "@track/api/commands/clients";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/lib/actions/run";
import {
  type ClientForm,
  clientForm,
  type EntryIdInput,
  idInput,
  type UpdateClientInput,
  updateClientInput,
} from "@/lib/schemas";

// The rules live in @track/api (data only); these wrap them with the session and word the result.

type Saved = { message: string /** URL segment of the client page, which changes with its code. */; slug: string };

export async function createClientAction(input: ClientForm): Promise<ActionResult<Saved>> {
  return runAction(clientForm, input, (v, actor, zone, t) => {
    const { name, slug } = clients.createClient(v, { actor, zone });
    return { message: t("clients.added", { name }), slug };
  });
}

export async function updateClientAction(input: UpdateClientInput): Promise<ActionResult<Saved>> {
  return runAction(updateClientInput, input, (v, actor, zone, t) => {
    const { name, slug } = clients.updateClient(v, { actor, zone });
    return { message: t("clients.updated", { name }), slug };
  });
}

/** Its projects stay, without a client (and with new INT-n keys). */
export async function deleteClientAction(input: EntryIdInput): Promise<ActionResult<{ message: string }>> {
  return runAction(idInput, input, (v, actor, zone, t) => {
    const { projects } = clients.deleteClient(v, { actor, zone });
    return { message: projects ? t("clients.removedWithProjects", { count: projects }) : t("clients.removed") };
  });
}
