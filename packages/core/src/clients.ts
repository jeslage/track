import { type Client, clients, getDb, projects } from "@track/db";
import { and, eq, isNull } from "drizzle-orm";
import { CLIENT_COLORS, type ClientColorName, isClientColor } from "./colors";
import { internalPrefix, nextProjectNumber } from "./projects";

export const listClients = (): Client[] =>
  getDb().select().from(clients).where(isNull(clients.deletedAt)).orderBy(clients.name).all();

export const findClient = (name: string): Client | undefined =>
  listClients().find(
    (c) => c.name.toLowerCase() === name.toLowerCase() || c.code?.toLowerCase() === name.toLowerCase(),
  );

const CODE_PATTERN = /^[A-Z][A-Z0-9]{1,7}$/;

/** Normalizes a client code to upper case and checks it; returns an error message or undefined. */
export function validateClientCode(code: string, exceptClientId?: string): string | undefined {
  const upper = code.trim().toUpperCase();
  if (!CODE_PATTERN.test(upper)) return "Use 2-8 letters or digits, starting with a letter (e.g. MA).";
  if (upper === internalPrefix()) return `'${upper}' is reserved for projects without a client.`;
  const clash = listClients().find((c) => c.code === upper && c.id !== exceptClientId);
  if (clash) return `'${upper}' is already used by ${clash.name}.`;
}

/** A free code derived from the name: the first two letters (MA for "Mayer"), longer or numbered on clashes. */
export function suggestClientCode(name: string): string {
  const letters = name.toUpperCase().replace(/[^A-Z0-9]/g, "") || "CL";
  const taken = new Set([internalPrefix(), ...listClients().map((c) => c.code)]);
  for (let len = 2; len <= Math.min(letters.length, 4); len++) {
    const candidate = letters.slice(0, len);
    if (CODE_PATTERN.test(candidate) && !taken.has(candidate)) return candidate;
  }
  const base = /^[A-Z]/.test(letters) ? letters.slice(0, 2).padEnd(2, "X") : "C";
  for (let i = 2; ; i++) if (!taken.has(`${base}${i}`)) return `${base}${i}`;
}

/** Checks a palette color name; returns an error message or undefined. */
export function validateClientColor(color: string): string | undefined {
  if (!isClientColor(color))
    return `Unknown color '${color}'. Choose one of: ${CLIENT_COLORS.map((c) => c.name).join(", ")}.`;
}

/** The first palette color no client uses yet; once all are used, cycles through the palette. */
export function suggestClientColor(): ClientColorName {
  const used = listClients().map((c) => c.color);
  const free = CLIENT_COLORS.find((c) => !used.includes(c.name));
  return (free ?? CLIENT_COLORS[used.length % CLIENT_COLORS.length]).name;
}

/** Adds a client; without a code one is suggested from the name, without a color the next free palette color is used. An existing client of that name is returned as is. */
export function addClient(name: string, code?: string, color?: string): Client {
  const existing = findClient(name);
  if (existing) return existing;
  const finalCode = code?.trim() ? code.trim().toUpperCase() : suggestClientCode(name);
  const finalColor = color?.trim() ? color.trim().toLowerCase() : suggestClientColor();
  return getDb().insert(clients).values({ name, code: finalCode, color: finalColor }).returning().get();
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

/** Soft delete; projects of the client stay, become client-less and get new INT numbers. */
export function removeClient(id: string) {
  const db = getDb();
  const moving = db.select().from(projects).where(eq(projects.clientId, id)).orderBy(projects.number).all();
  for (const p of moving)
    db.update(projects)
      .set({ clientId: null, number: nextProjectNumber(null) })
      .where(eq(projects.id, p.id))
      .run();
  db.update(clients).set({ deletedAt: new Date().toISOString() }).where(eq(clients.id, id)).run();
}
