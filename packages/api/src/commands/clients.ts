import {
  clientProjectCount,
  createClient as coreCreateClient,
  updateClient as coreUpdateClient,
  parseRate,
  removeClient,
} from "@track/core";
import { cleanProperties } from "@track/core/pure";
import type { ClientForm, EntryIdInput, UpdateClientInput } from "@track/shared/schemas";
import type { Ctx } from "../context";
import { clientSlug } from "../queries";

/** The saved client: its name, and the URL segment of its page, which changes with its code. */
export type SavedClient = { name: string; slug: string };

/** Form rate → cents; empty means none. (The form schema already checked the shape.) */
const rateOf = (rate: string) => (rate ? (parseRate(rate) ?? null) : null);

export function createClient(input: ClientForm, ctx: Ctx): SavedClient {
  const client = coreCreateClient(
    {
      name: input.name,
      code: input.code,
      color: input.color,
      notes: input.notes,
      currency: input.currency || null,
      rateCents: rateOf(input.rate),
      properties: cleanProperties(input.properties),
    },
    ctx.actor,
  );
  return { name: client.name, slug: clientSlug(client) as string };
}

export function updateClient(input: UpdateClientInput, ctx: Ctx): SavedClient {
  const client = coreUpdateClient(
    input.id,
    {
      name: input.name,
      // An empty code keeps the current one (a legacy client without a code stays without).
      ...(input.code ? { code: input.code } : {}),
      ...(input.color ? { color: input.color } : {}),
      notes: input.notes,
      currency: input.currency || null,
      rateCents: rateOf(input.rate),
      properties: cleanProperties(input.properties),
    },
    ctx.actor,
  );
  return { name: client.name, slug: clientSlug(client) as string };
}

/** Its projects stay, without a client (and with new INT-n keys). Returns how many there were. */
export function deleteClient(input: EntryIdInput, ctx: Ctx): { projects: number } {
  const projects = clientProjectCount(input.id);
  removeClient(input.id, ctx.actor);
  return { projects };
}
