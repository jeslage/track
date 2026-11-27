import { randomBytes, randomUUID } from "node:crypto";
import { TrackError } from "@track/core";
import { type Db, getDb, user, verification } from "@track/db";
import { and, eq, like } from "drizzle-orm";
import { RESET_LINK_SECONDS } from "./auth";
import { membershipOf } from "./org";

/**
 * A password-reset link made by hand, for somebody who lost their password on a server that can't send mail (or whose
 * mail isn't working): whoever runs the server asks for it, so it needs the server's database, which is the same
 * trust as reading it. It is the link the mail would have carried:
 * one use, one hour, and using it ends every login of that person. An earlier unused link of theirs stops working.
 */
export function createResetLink(
  input: { email: string; baseUrl: string },
  db: Db = getDb(),
): { url: string; expiresAt: Date; name: string } {
  const email = input.email.trim().toLowerCase();
  const person = db.select().from(user).where(eq(user.email, email)).get();
  // Only members: an account that is no member can't use anything anyway.
  if (!person || !membershipOf(person.id, db)) throw new TrackError(`There is no member with the address ${email}.`);
  const token = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + RESET_LINK_SECONDS * 1000);
  db.transaction((tx) => {
    tx.delete(verification)
      .where(and(like(verification.identifier, "reset-password:%"), eq(verification.value, person.id)))
      .run();
    tx.insert(verification)
      .values({
        id: randomUUID(),
        identifier: `reset-password:${token}`,
        value: person.id,
        expiresAt,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .run();
  });
  return { url: `${input.baseUrl.replace(/\/+$/, "")}/reset-password?token=${token}`, expiresAt, name: person.name };
}
