"use server";

import { clientProjectCount, createClient, parseRate, removeClient, updateClient } from "@track/core";
import { cleanProperties } from "@track/core/pure";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/lib/actions/run";
import { clientSlug } from "@/lib/data";
import {
  type ClientForm,
  clientForm,
  type EntryIdInput,
  idInput,
  type UpdateClientInput,
  updateClientInput,
} from "@/lib/schemas";

type Saved = { message: string /** URL segment of the client page, which changes with its code. */; slug: string };

/** Form rate → cents; empty means none. (The form schema already checked the shape.) */
const rateOf = (rate: string) => (rate ? (parseRate(rate) ?? null) : null);

export async function createClientAction(input: ClientForm): Promise<ActionResult<Saved>> {
  return runAction(clientForm, input, (v, actor, _zone, t) => {
    const client = createClient(
      {
        name: v.name,
        code: v.code,
        color: v.color,
        notes: v.notes,
        currency: v.currency || null,
        rateCents: rateOf(v.rate),
        properties: cleanProperties(v.properties),
      },
      actor,
    );
    return { message: t("clients.added", { name: client.name }), slug: clientSlug(client) as string };
  });
}

export async function updateClientAction(input: UpdateClientInput): Promise<ActionResult<Saved>> {
  return runAction(updateClientInput, input, (v, actor, _zone, t) => {
    const client = updateClient(
      v.id,
      {
        name: v.name,
        // An empty code keeps the current one (a legacy client without a code stays without).
        ...(v.code ? { code: v.code } : {}),
        ...(v.color ? { color: v.color } : {}),
        notes: v.notes,
        currency: v.currency || null,
        rateCents: rateOf(v.rate),
        properties: cleanProperties(v.properties),
      },
      actor,
    );
    return { message: t("clients.updated", { name: client.name }), slug: clientSlug(client) as string };
  });
}

/** Its projects stay, without a client (and with new INT-n keys). */
export async function deleteClientAction(input: EntryIdInput): Promise<ActionResult<{ message: string }>> {
  return runAction(idInput, input, (v, actor, _zone, t) => {
    const n = clientProjectCount(v.id);
    removeClient(v.id, actor);
    return { message: n ? t("clients.removedWithProjects", { count: n }) : t("clients.removed") };
  });
}
