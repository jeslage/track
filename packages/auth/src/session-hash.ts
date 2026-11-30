import { createHash } from "node:crypto";
import type { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { type Db, session } from "@track/db";
import { eq, like, not } from "drizzle-orm";

/**
 * Session tokens at rest. A token is a working login (the browser's cookie, a device's bearer token), so the database
 * keeps only its SHA-256: a leaked file or backup then holds nothing anybody can sign in with. A token is 32 random
 * characters, so a plain unsalted hash is enough (there is nothing to guess or look up in a table).
 *
 * Better Auth has no option for this, so the adapter is wrapped: a `token` in a query on the `session` model is hashed
 * before it reaches the database, and a row that was found by its raw token is handed back with that raw token (Better
 * Auth signs it into the cookie again when it slides the session's expiry). A listing of sessions shows only hashes.
 */
const PREFIX = "h1:";

type DBAdapter = ReturnType<ReturnType<typeof drizzleAdapter>>;

/** What the database holds for a session token. The prefix tells a hash from an old plain token. */
export const hashSessionToken = (token: string) => PREFIX + createHash("sha256").update(token).digest("hex");

type Where = { field: string; value: unknown; operator?: string };
type Row = Record<string, unknown>;

/** The where clauses with each token hashed, and the one raw token they looked up by equality, if any. */
function hashedWhere<W extends Where>(
  where: W[] | undefined,
  /** Deletes and bulk updates: a value that already is a hash (Better Auth lists sessions, then deletes the ones it listed) stays. */
  passHashes = false,
): { where: W[] | undefined; raw?: string } {
  let raw: string | undefined;
  const mapped = where?.map((clause) => {
    if (clause.field !== "token") return clause;
    const op = clause.operator ?? "eq";
    // Never for a lookup: a hash must not log anybody in (the bearer plugin accepts an unsigned token). Deleting a row
    // by its hash is harmless: whoever knows it could delete the row from the file anyway.
    const keep = (v: unknown) => (passHashes && typeof v === "string" && v.startsWith(PREFIX) ? v : undefined);
    if (op === "eq" && typeof clause.value === "string") {
      if (keep(clause.value)) return clause;
      raw = clause.value;
      return { ...clause, value: hashSessionToken(clause.value) };
    }
    if (op === "in" && Array.isArray(clause.value))
      return {
        ...clause,
        value: clause.value.map((v) => keep(v) ?? (typeof v === "string" ? hashSessionToken(v) : v)),
      };
    // Nothing asks the session table anything else by token: fail closed rather than compare a raw value to hashes.
    throw new Error(`session.token can't be queried with "${op}"`);
  });
  return { where: mapped, raw };
}

const withRaw = <T>(row: T, raw: string | undefined): T =>
  raw !== undefined && row && typeof row === "object" && "token" in row ? { ...row, token: raw } : row;

/** The adapter, with session tokens hashed on their way in. Every other model passes through untouched. */
export function hashSessionTokens<A extends DBAdapter>(adapter: A): A {
  const mine = (model: string) => model === "session";
  // Methods that take a where and return a row (or nothing).
  const byWhere =
    <D extends { model: string; where: Where[] }, R>(fn: (d: D) => Promise<R>) =>
    async (data: D): Promise<R> => {
      if (!mine(data.model)) return fn(data);
      const { where, raw } = hashedWhere(data.where);
      const out = await fn({ ...data, where: where as D["where"] });
      return withRaw(out, raw);
    };
  return {
    ...adapter,
    create: async (data: { model: string; data: Row }) => {
      if (!mine(data.model) || typeof data.data.token !== "string") return adapter.create(data as never);
      const raw = data.data.token;
      const out = await adapter.create({ ...data, data: { ...data.data, token: hashSessionToken(raw) } } as never);
      return withRaw(out, raw);
    },
    findOne: byWhere((d: { model: string; where: Where[] }) => adapter.findOne(d as never)),
    update: async (data: { model: string; where: Where[]; update: Row }) => {
      if (!mine(data.model)) return adapter.update(data as never);
      const { where, raw } = hashedWhere(data.where);
      const update =
        typeof data.update.token === "string"
          ? { ...data.update, token: hashSessionToken(data.update.token) }
          : data.update;
      return withRaw(await adapter.update({ ...data, where, update } as never), raw);
    },
    findMany: async (data: { model: string; where?: Where[] }) => {
      if (!mine(data.model)) return adapter.findMany(data as never);
      const { where, raw } = hashedWhere(data.where);
      const rows = await adapter.findMany({ ...data, where } as never);
      return (rows as unknown[]).map((r) => withRaw(r, raw));
    },
    count: async (data: { model: string; where?: Where[] }) =>
      adapter.count(mine(data.model) ? ({ ...data, where: hashedWhere(data.where).where } as never) : (data as never)),
    updateMany: async (data: { model: string; where: Where[]; update: Row }) =>
      adapter.updateMany(
        mine(data.model) ? ({ ...data, where: hashedWhere(data.where, true).where } as never) : (data as never),
      ),
    delete: async (data: { model: string; where: Where[] }) =>
      adapter.delete(
        mine(data.model) ? ({ ...data, where: hashedWhere(data.where, true).where } as never) : (data as never),
      ),
    deleteMany: async (data: { model: string; where: Where[] }) =>
      adapter.deleteMany(
        mine(data.model) ? ({ ...data, where: hashedWhere(data.where, true).where } as never) : (data as never),
      ),
    consumeOne: byWhere((d: { model: string; where: Where[] }) => adapter.consumeOne(d as never)),
    incrementOne: async (data: { model: string; where: Where[] }) =>
      adapter.incrementOne(
        mine(data.model) ? ({ ...data, where: hashedWhere(data.where).where } as never) : (data as never),
      ),
    // A transaction hands its callback a second adapter: it needs the same wrapping.
    transaction: (callback: (trx: never) => Promise<unknown>) =>
      adapter.transaction((trx) => callback(hashSessionTokens(trx as unknown as DBAdapter) as never)),
  } as A;
}

const migrated = new WeakSet<object>();

/**
 * Turns the plain tokens that sessions had before hashing into hashes. Returns how many it changed. Everybody stays
 * logged in: the token a browser or device holds is still the one that hashes to what is stored now.
 */
export function migrateSessionTokens(db: Db): number {
  return db.transaction((tx) => {
    const old = tx
      .select({ id: session.id, token: session.token })
      .from(session)
      .where(not(like(session.token, `${PREFIX}%`)))
      .all();
    for (const row of old)
      tx.update(session)
        .set({ token: hashSessionToken(row.token) })
        .where(eq(session.id, row.id))
        .run();
    return old.length;
  });
}

/** `migrateSessionTokens`, once per database per process (the first `createAuth` on it). */
export function hashStoredSessionTokens(db: Db) {
  if (migrated.has(db)) return;
  migrated.add(db);
  migrateSessionTokens(db);
}
