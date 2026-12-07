import { type Client, clientMembers, clients, getDb, projectMembers, projects } from "@track/db";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { type Actor, assertCan } from "./actor";
import { CLIENT_COLORS, type ClientColorName, isClientColor } from "./colors";
import { checkedNotes, checkedProperties, TrackError } from "./errors";
import { checkedRateCents, internalPrefix, nextProjectNumber } from "./projects";
import { isCurrency, type Property } from "./pure";
import { isScoped, orgWide, projectScope } from "./scope";
import { insertRow, softDelete, updateRow } from "./store";

/**
 * Clients. A scoped actor sees its organization's clients, and (unless it may work on every project) only those that
 * have a project it can see.
 */
export function listClients(actor?: Actor): Client[] {
  const scoped = isScoped(actor);
  let visible: string[] | undefined;
  if (scoped && actor.assigned !== "all") {
    const rows = getDb().select({ id: projects.clientId }).from(projects).where(projectScope(actor)).all();
    visible = [...actor.assignedClients, ...rows.map((r) => r.id).filter((id): id is string => id !== null)];
  }
  return getDb()
    .select()
    .from(clients)
    .where(
      and(
        isNull(clients.deletedAt),
        scoped && actor.orgId ? eq(clients.orgId, actor.orgId) : undefined,
        visible ? (visible.length ? inArray(clients.id, visible) : sql`0`) : undefined,
      ),
    )
    .orderBy(clients.name)
    .all();
}

export const findClient = (name: string, actor?: Actor): Client | undefined =>
  listClients(actor).find(
    (c) => c.name.toLowerCase() === name.toLowerCase() || c.code?.toLowerCase() === name.toLowerCase(),
  );

const CODE_PATTERN = /^\p{L}[\p{L}\p{N}]{1,2}$/u;

/** Normalizes a client code to upper case and checks it; returns an error message or undefined. */
export function validateClientCode(code: string, exceptClientId?: string, actor?: Actor): string | undefined {
  const upper = code.trim().toUpperCase();
  if (!CODE_PATTERN.test(upper)) return "Use 2-3 letters or digits, starting with a letter (e.g. MA or ÄB).";
  if (upper === internalPrefix()) return `'${upper}' is reserved for projects without a client.`;
  const clash = listClients(actor && orgWide(actor)).find((c) => c.code === upper && c.id !== exceptClientId);
  if (clash) return `'${upper}' is already used by ${clash.name}.`;
}

/** A free code derived from the name: the first two letters (MA for "Mayer"), three letters or numbered on clashes. */
export function suggestClientCode(name: string, actor?: Actor): string {
  const letters = name.toUpperCase().replace(/[^\p{L}\p{N}]/gu, "") || "CL";
  const taken = new Set([internalPrefix(), ...listClients(actor && orgWide(actor)).map((c) => c.code)]);
  for (let len = 2; len <= Math.min(letters.length, 3); len++) {
    const candidate = letters.slice(0, len);
    if (CODE_PATTERN.test(candidate) && !taken.has(candidate)) return candidate;
  }
  const base = /^\p{L}/u.test(letters) ? letters.slice(0, 2).padEnd(2, "X") : "C";
  for (let i = 2; ; i++) if (!taken.has(`${base}${i}`)) return `${base}${i}`;
}

/** Checks a palette color name; returns an error message or undefined. */
export function validateClientColor(color: string): string | undefined {
  if (!isClientColor(color))
    return `Unknown color '${color}'. Choose one of: ${CLIENT_COLORS.map((c) => c.name).join(", ")}.`;
}

/** The first palette color no client uses yet; once all are used, cycles through the palette. */
export function suggestClientColor(actor?: Actor): ClientColorName {
  const used = listClients(actor && orgWide(actor)).map((c) => c.color);
  const free = CLIENT_COLORS.find((c) => !used.includes(c.name));
  return (free ?? CLIENT_COLORS[used.length % CLIENT_COLORS.length]).name;
}

/** A live client of the actor's organization (managing clients is an organization-wide right). */
const activeClient = (id: string, actor: Actor): Client | undefined =>
  getDb()
    .select()
    .from(clients)
    .where(
      and(
        eq(clients.id, id),
        isNull(clients.deletedAt),
        isScoped(actor) && actor.orgId ? eq(clients.orgId, actor.orgId) : undefined,
      ),
    )
    .get();

/** A trimmed, non-empty client name no other client has. */
function checkedClientName(name: string, actor: Actor, exceptClientId?: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new TrackError("Enter a name.");
  const clash = listClients(orgWide(actor)).find(
    (c) => c.id !== exceptClientId && c.name.toLowerCase() === trimmed.toLowerCase(),
  );
  if (clash) throw new TrackError(`Client '${clash.name}' already exists.`);
  return trimmed;
}

/** A client's currency and default rate, checked together: a rate needs a currency, and a currency must be a two-decimal ISO code. */
function checkedMoney(
  currency: string | null | undefined,
  rateCents: number | null | undefined,
): { currency: string | null; rateCents: number | null } {
  const code = currency?.trim().toUpperCase() || null;
  if (code && !isCurrency(code)) throw new TrackError(`'${currency}' isn't a currency code like EUR or USD.`);
  const rate = checkedRateCents(rateCents);
  if (rate !== null && !code) throw new TrackError("Set a currency before setting a rate.");
  return { currency: code, rateCents: rate };
}

/**
 * Adds a client, or throws if the name, code or color is taken or invalid. Without a code one is suggested from
 * the name, without a color the next free palette color is used.
 */
export function createClient(
  input: {
    name: string;
    code?: string;
    color?: string;
    notes?: string | null;
    properties?: Property[];
    currency?: string | null;
    rateCents?: number | null;
  },
  actor?: Actor,
): Client {
  const who = assertCan(actor, "client:manage");
  const name = checkedClientName(input.name, who);
  let code: string;
  if (input.code?.trim()) {
    code = input.code.trim().toUpperCase();
    const error = validateClientCode(code, undefined, who);
    if (error) throw new TrackError(error);
  } else code = suggestClientCode(name, who);
  let color: string;
  if (input.color?.trim()) {
    color = input.color.trim().toLowerCase();
    const error = validateClientColor(color);
    if (error) throw new TrackError(error);
  } else color = suggestClientColor(who);
  const money = checkedMoney(input.currency, input.rateCents);
  return insertRow(
    clients,
    {
      name,
      code,
      color,
      notes: checkedNotes(input.notes),
      properties: checkedProperties(input.properties),
      ...money,
    },
    undefined,
    who,
  );
}

/** Like `createClient`, but an existing client of that name is returned as is (for "use or create" flows). */
export function addClient(name: string, code?: string, color?: string, actor?: Actor): Client {
  return findClient(name, actor) ?? createClient({ name, code, color }, actor);
}

/** Changes a client; the name, code and color are checked like in `createClient`. Renaming the code changes project keys. */
export function updateClient(
  id: string,
  set: Partial<Pick<Client, "name" | "code" | "color" | "notes" | "currency" | "rateCents" | "properties">>,
  actor?: Actor,
): Client {
  const who = assertCan(actor, "client:manage");
  const current = activeClient(id, who);
  if (!current) throw new TrackError("That client doesn't exist.");
  const values: typeof set = { ...set };
  if (set.name !== undefined) values.name = checkedClientName(set.name, who, id);
  if (set.code !== undefined && set.code !== null) {
    const code = set.code.trim().toUpperCase();
    const error = code === current.code ? undefined : validateClientCode(code, id, who);
    if (error) throw new TrackError(error);
    values.code = code;
  }
  if (set.color) {
    const color = set.color.trim().toLowerCase();
    const error = validateClientColor(color);
    if (error) throw new TrackError(error);
    values.color = color;
  }
  if (set.notes !== undefined) values.notes = checkedNotes(set.notes);
  if (set.properties !== undefined) values.properties = checkedProperties(set.properties);
  if (set.currency !== undefined || set.rateCents !== undefined) {
    Object.assign(
      values,
      checkedMoney(
        set.currency === undefined ? current.currency : set.currency,
        set.rateCents === undefined ? current.rateCents : set.rateCents,
      ),
    );
  }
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
  const who = assertCan(actor, "client:manage");
  if (!activeClient(id, who)) throw new TrackError("That client doesn't exist.");
  const db = getDb();
  const moving = db.select().from(projects).where(eq(projects.clientId, id)).orderBy(projects.number).all();
  db.transaction((tx) => {
    // The people who worked for the client keep what they reached through it: each moved project gets their own row
    // there (a client lead leads them), or they would lose sight of their projects and entries.
    const team = tx.select().from(clientMembers).where(eq(clientMembers.clientId, id)).all();
    for (const p of moving)
      for (const t of team) {
        const row = tx.insert(projectMembers).values({ projectId: p.id, userId: t.userId, role: t.role });
        if (t.role === "lead")
          row
            .onConflictDoUpdate({ target: [projectMembers.projectId, projectMembers.userId], set: { role: "lead" } })
            .run();
        else row.onConflictDoNothing().run();
      }
    tx.delete(clientMembers).where(eq(clientMembers.clientId, id)).run();
    for (const p of moving)
      updateRow(
        projects,
        p.id,
        { clientId: null, number: nextProjectNumber(null, isScoped(who) ? who.orgId : null) },
        tx,
      );
    softDelete(clients, id, undefined, tx);
  });
}
