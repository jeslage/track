import { type Client, clients, getDb, projects } from "@track/db";
import { and, eq, isNull } from "drizzle-orm";

export const listClients = (): Client[] =>
  getDb().select().from(clients).where(isNull(clients.deletedAt)).orderBy(clients.name).all();

export const findClient = (name: string): Client | undefined =>
  listClients().find(
    (c) => c.name.toLowerCase() === name.toLowerCase() || c.code?.toLowerCase() === name.toLowerCase(),
  );

export function addClient(name: string, code?: string): Client {
  const existing = findClient(name);
  if (existing) return existing;
  return getDb()
    .insert(clients)
    .values({ name, code: code || null })
    .returning()
    .get();
}

export function updateClient(id: string, set: Partial<Pick<Client, "name" | "code" | "color" | "notes">>): Client {
  return getDb().update(clients).set(set).where(eq(clients.id, id)).returning().get();
}

export const clientProjectCount = (id: string): number =>
  getDb()
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.clientId, id), isNull(projects.deletedAt)))
    .all().length;

/** Soft delete; projects of the client stay and become client-less. */
export function removeClient(id: string) {
  const db = getDb();
  db.update(projects).set({ clientId: null }).where(eq(projects.clientId, id)).run();
  db.update(clients).set({ deletedAt: new Date().toISOString() }).where(eq(clients.id, id)).run();
}
