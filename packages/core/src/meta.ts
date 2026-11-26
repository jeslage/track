import { getDb, meta } from "@track/db";
import { eq } from "drizzle-orm";

// Small key/value state of this database: the server's id, a client's sync cursor. Local, never synced.

export const getMeta = (key: string): string | undefined =>
  getDb().select().from(meta).where(eq(meta.key, key)).get()?.value;

export function setMeta(key: string, value: string) {
  getDb().insert(meta).values({ key, value }).onConflictDoUpdate({ target: meta.key, set: { value } }).run();
}

export const deleteMeta = (key: string) => {
  getDb().delete(meta).where(eq(meta.key, key)).run();
};
