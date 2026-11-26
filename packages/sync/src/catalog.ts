import type { ClientRow, ProjectRow } from "./protocol";

/** What the server does with one uploaded client or project. */
export type CatalogAction =
  /** Same id on the server: the newer `updatedAt` wins (a delete wins a tie). */
  | { kind: "update"; serverId: string }
  /** A different id, but the same thing (same name or slug): use the server's row as it is. */
  | { kind: "match"; serverId: string }
  /** Unknown to the server: add it (as a tombstone if it was deleted). */
  | { kind: "create"; serverId: string };

const same = (a: string | null, b: string | null) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

/**
 * Decides, for every uploaded client and project, whether it is the server's already, the same thing under another
 * id, or new. Pure; the caller applies the decisions (and assigns codes and numbers, which need the server's data).
 *
 * Only live rows are matched by name, code or slug: a deleted client or project is never merged into a live one.
 * `clientIds` maps each uploaded client id to the id it has on the server, which uploaded projects must use.
 */
export function planCatalog(input: {
  clients: ClientRow[];
  projects: ProjectRow[];
  serverClients: ClientRow[];
  serverProjects: ProjectRow[];
}) {
  const clientIds = new Map<string, string>();
  const clients = input.clients.map((local) => {
    const byId = input.serverClients.find((c) => c.id === local.id);
    const live = (c: ClientRow) => c.deletedAt === null;
    const twin =
      local.deletedAt === null
        ? (input.serverClients.find((c) => live(c) && same(c.name, local.name)) ??
          (local.code ? input.serverClients.find((c) => live(c) && c.code && same(c.code, local.code)) : undefined))
        : undefined;
    const action: CatalogAction = byId
      ? { kind: "update", serverId: byId.id }
      : twin
        ? { kind: "match", serverId: twin.id }
        : { kind: "create", serverId: local.id };
    clientIds.set(local.id, action.serverId);
    return { local, action };
  });

  const projects = input.projects.map((local) => {
    const byId = input.serverProjects.find((p) => p.id === local.id);
    const clientId = local.clientId === null ? null : (clientIds.get(local.clientId) ?? local.clientId);
    const live = (p: ProjectRow) => p.deletedAt === null;
    const twin =
      local.deletedAt === null
        ? (input.serverProjects.find((p) => live(p) && local.slug && p.slug && same(p.slug, local.slug)) ??
          input.serverProjects.find((p) => live(p) && p.clientId === clientId && same(p.name, local.name)))
        : undefined;
    const action: CatalogAction = byId
      ? { kind: "update", serverId: byId.id }
      : twin
        ? { kind: "match", serverId: twin.id }
        : { kind: "create", serverId: local.id };
    return { local, action, clientId };
  });

  return { clients, projects, clientIds };
}
