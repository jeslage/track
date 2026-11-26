import { type Client, clients, getDb, projects } from "@track/db";
import { and, eq, isNull } from "drizzle-orm";
import { type Actor, assertCan } from "./actor";
import { CLIENT_COLORS, type ClientColorName, isClientColor } from "./colors";
import { TrackError } from "./errors";
import { internalPrefix, nextProjectNumber } from "./projects";
import { insertRow, softDelete, updateRow } from "./store";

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

const activeClient = (id: string): Client | undefined =>
  getDb()
    .select()
    .from(clients)
    .where(and(eq(clients.id, id), isNull(clients.deletedAt)))
    .get();

/** A trimmed, non-empty client name no other client has. */
function checkedClientName(name: string, exceptClientId?: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new TrackError("Enter a name.");
  const clash = listClients().find((c) => c.id !== exceptClientId && c.name.toLowerCase() === trimmed.toLowerCase());
  if (clash) throw new TrackError(`Client '${clash.name}' already exists.`);
  return trimmed;
}

/**
 * Adds a client, or throws if the name, code or color is taken or invalid. Without a code one is suggested from
 * the name, without a color the next free palette color is used.
 */
export function createClient(
  input: { name: string; code?: string; color?: string; notes?: string },
  actor?: Actor,
): Client {
  assertCan(actor, "client:manage");
  const name = checkedClientName(input.name);
  let code: string;
  if (input.code?.trim()) {
    code = input.code.trim().toUpperCase();
    const error = validateClientCode(code);
    if (error) throw new TrackError(error);
  } else code = suggestClientCode(name);
  let color: string;
  if (input.color?.trim()) {
    color = input.color.trim().toLowerCase();
    const error = validateClientColor(color);
    if (error) throw new TrackError(error);
  } else color = suggestClientColor();
  return insertRow(clients, { name, code, color, notes: input.notes?.trim() || null });
}

/** Like `createClient`, but an existing client of that name is returned as is (for "use or create" flows). */
export function addClient(name: string, code?: string, color?: string, actor?: Actor): Client {
  return findClient(name) ?? createClient({ name, code, color }, actor);
}

/** Changes a client; the name, code and color are checked like in `createClient`. Renaming the code changes project keys. */
export function updateClient(
  id: string,
  set: Partial<Pick<Client, "name" | "code" | "color" | "notes">>,
  actor?: Actor,
): Client {
  assertCan(actor, "client:manage");
  const current = activeClient(id);
  if (!current) throw new TrackError("That client doesn't exist.");
  const values: typeof set = { ...set };
  if (set.name !== undefined) values.name = checkedClientName(set.name, id);
  if (set.code !== undefined && set.code !== null) {
    const code = set.code.trim().toUpperCase();
    const error = code === current.code ? undefined : validateClientCode(code, id);
    if (error) throw new TrackError(error);
    values.code = code;
  }
  if (set.color) {
    const color = set.color.trim().toLowerCase();
    const error = validateClientColor(color);
    if (error) throw new TrackError(error);
    values.color = color;
  }
  if (typeof set.notes === "string") values.notes = set.notes.trim() || null;
  return updateRow(clients, id, values);
}

export const clientProjectCount = (id: string): number =>
  getDb()
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.clientId, id), isNull(projects.deletedAt)))
    .all().length;

/** Soft delete; projects of the client stay, become client-less and get new INT numbers. */
export function removeClient(id: string, actor?: Actor) {
  assertCan(actor, "client:manage");
  if (!activeClient(id)) throw new TrackError("That client doesn't exist.");
  const db = getDb();
  const moving = db.select().from(projects).where(eq(projects.clientId, id)).orderBy(projects.number).all();
  for (const p of moving) updateRow(projects, p.id, { clientId: null, number: nextProjectNumber(null) });
  softDelete(clients, id);
}
