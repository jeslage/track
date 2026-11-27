import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { account, type Db, deviceCode, getDb, session, user, verification } from "@track/db";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { bearer, deviceAuthorization } from "better-auth/plugins";
import { and, asc, count, eq, gt, like } from "drizzle-orm";
import { acceptInvitation, INVITATION_HEADER, pendingInvitation } from "./org";

export type AuthOptions = {
  /** At least 32 random characters (`openssl rand -hex 32`). */
  secret: string;
  /** The public address of the server, e.g. https://track.example.com. Cookies, redirects and origin checks use it. */
  baseUrl: string;
  /** More origins allowed to call the auth endpoints, besides `baseUrl`. */
  trustedOrigins?: string[];
  /** The one header your reverse proxy sets to the client's address (e.g. `x-forwarded-for`), for rate limiting. */
  ipHeader?: string;
  /** Called once, with the user's id, when the owner account has been created. */
  onOwnerCreated?: (userId: string) => void | Promise<void>;
  /**
   * Needed to create the first account (sent in the `x-track-setup-code` header), so that whoever finds a fresh server
   * first can't make themselves its owner. Leave it out where nobody else can reach the server (localhost).
   */
  setupCode?: string;
  /**
   * Sends the mail with a password-reset link. Without it "forgot password" is off (the endpoint refuses), and the only
   * way back for somebody who lost their password is being removed and invited again.
   */
  sendResetPassword?: (input: { to: string; name: string; url: string }) => Promise<void>;
  /**
   * Called after somebody changed their password while signed in: tells them by mail, so a change they didn't make
   * is noticed. A failure is logged and never undoes the change.
   */
  onPasswordChanged?: (input: { to: string; name: string }) => Promise<void>;
  /** How often a CLI may poll while waiting for approval. Tests shorten it. */
  deviceInterval?: `${number}s`;
  /** More plugins, e.g. Next's `nextCookies()`, which has to come last. */
  plugins?: Parameters<typeof betterAuth>[0]["plugins"];
  db?: Db;
};

const DAY = 60 * 60 * 24;

/** How long a reset link works, and how soon another one may be mailed to the same person. */
export const RESET_LINK_SECONDS = 60 * 60;
const RESET_MAIL_GAP_MS = 2 * 60_000;

/** What a device's bearer token may do on /api/auth: end its own login, and ask who it is. Everything else is the browser's. */
const BEARER_PATHS = new Set(["/sign-out", "/get-session"]);

const digest = (value: string) => createHash("sha256").update(value).digest();
const sameSecret = (given: string, expected: string) => timingSafeEqual(digest(given), digest(expected));

/** An error's text for a log line, without any email address in it (SMTP and our own errors may echo one). */
const redact = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/\S+@\S+/g, "…");

/**
 * A display name a person can read: 1 to 100 characters, no spaces around it, no control or invisible characters (a
 * zero-width name would show as nothing), and at least one letter, digit or symbol. Better Auth takes anything.
 */
const INVISIBLE = /[\p{Cc}\p{Zl}\p{Zp}\u200b\u200c\u200e\u200f\u2060\ufeff]/u;
const VISIBLE = /[\p{L}\p{N}\p{Extended_Pictographic}]/u;
const goodName = (name: unknown): boolean =>
  typeof name === "string" &&
  name.length >= 1 &&
  name.length <= 100 &&
  name === name.trim() &&
  !INVISIBLE.test(name) &&
  VISIBLE.test(name);

/** How many accounts exist. */
export function userCount(db: Db = getDb()): number {
  return db.select({ n: count() }).from(user).get()?.n ?? 0;
}

/** The first account ever created: the owner. Undefined while nobody has signed up. */
export function ownerId(db: Db = getDb()): string | undefined {
  return db.select({ id: user.id }).from(user).orderBy(asc(user.createdAt), asc(user.id)).limit(1).get()?.id;
}

/**
 * Accounts for a track server (Better Auth): one owner who signs in with email and password, and the CLI, which logs
 * in through the device flow (the owner approves a code in the browser) and gets a long-lived bearer token. Each such
 * login is a row in `session` with the machine's `User-Agent`, so it can be listed and revoked.
 *
 * Sign-up is open exactly once: the first account is the owner. After that nobody can register without an invitation
 * (`createInvitation`): the sign-up must carry its id in the `x-track-invitation` header, and use the invited email.
 */
export function createAuth(options: AuthOptions) {
  const db = options.db ?? getDb();
  /** The pending invitation this sign-up carries, if its email is the one invited. */
  const invitationFor = (headers: Headers | undefined, email: unknown) => {
    const id = headers?.get(INVITATION_HEADER);
    const found = id ? pendingInvitation(id, db) : undefined;
    return found && typeof email === "string" && found.email === email.trim().toLowerCase() ? found : undefined;
  };
  return betterAuth({
    secret: options.secret,
    baseURL: options.baseUrl,
    trustedOrigins: options.trustedOrigins,
    // The adapter awaits our synchronous drizzle driver, which works; transactions stay off (its default), because
    // it would hand an async function to the sync driver's transaction.
    database: drizzleAdapter(db, { provider: "sqlite", schema: { user, session, account, verification, deviceCode } }),
    emailAndPassword: {
      enabled: true,
      resetPasswordTokenExpiresIn: RESET_LINK_SECONDS,
      // A reset ends every login of the person, the browsers and the CLI devices: they forgot the password, or
      // somebody else had it, and either way the old logins shouldn't outlive it.
      revokeSessionsOnPasswordReset: true,
      ...(options.sendResetPassword && {
        sendResetPassword: async ({ user: who, url, token }) => {
          // At most one mail every two minutes per person, so nobody can mail-bomb an address by asking over and over.
          // The mark is written only for a mail that goes out, in the same transaction that checks it: a request that
          // is held back doesn't renew the wait (or anyone could keep a person from ever getting a mail), and two
          // requests at once can't both be held back, or both go out.
          const mark = `reset-mail:${who.id}`;
          const mayMail = db.transaction((tx) => {
            const recent = tx
              .select({ id: verification.id })
              .from(verification)
              .where(
                and(
                  eq(verification.identifier, mark),
                  gt(verification.createdAt, new Date(Date.now() - RESET_MAIL_GAP_MS)),
                ),
              )
              .get();
            if (recent) {
              // nobody is going to get this token: don't leave a working link lying around
              tx.delete(verification)
                .where(eq(verification.identifier, `reset-password:${token}`))
                .run();
              return false;
            }
            tx.delete(verification).where(eq(verification.identifier, mark)).run();
            const now = new Date();
            tx.insert(verification)
              .values({
                id: randomUUID(),
                identifier: mark,
                value: who.id,
                expiresAt: new Date(now.getTime() + RESET_MAIL_GAP_MS),
                createdAt: now,
                updatedAt: now,
              })
              .run();
            return true;
          });
          if (!mayMail) return;
          // Not awaited: a known address would otherwise answer slower than an unknown one, which tells which
          // addresses have accounts. A failure is logged without the address's local part or the link, and lets
          // them ask again at once.
          options.sendResetPassword?.({ to: who.email, name: who.name || who.email, url }).catch((e: unknown) => {
            db.delete(verification).where(eq(verification.identifier, mark)).run();
            console.error(`reset mail to …@${who.email.split("@")[1]} failed:`, redact(e));
          });
        },
      }),
      // After a reset nothing the old password (or whoever had it) set up may survive: the logins are gone already
      // (`revokeSessionsOnPasswordReset`); also a `track login` approved but not yet collected, which would otherwise
      // still turn into a fresh login, and the person's other unused reset links.
      onPasswordReset: async ({ user: who }) => {
        db.transaction((tx) => {
          tx.delete(deviceCode).where(eq(deviceCode.userId, who.id)).run();
          tx.delete(verification)
            .where(and(like(verification.identifier, "reset-password:%"), eq(verification.value, who.id)))
            .run();
        });
      },
    },
    session: { expiresIn: 180 * DAY, updateAge: DAY }, // a CLI isn't logged out weekly; revoke it from the devices page
    rateLimit: {
      enabled: true, // also outside production
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 5 },
        // Generous on purpose: without a trusted address header everyone shares these buckets, and a mail is already held
        // to one per person every two minutes, and a token can't be guessed.
        "/request-password-reset": { window: 60, max: 20 },
        "/reset-password": { window: 60, max: 30 },
        // A hijacked browser session must not be able to guess the current password online without limit.
        "/change-password": { window: 60, max: 5 },
      },
    },
    // The client's address comes from the one header the reverse proxy sets, or from nowhere: Better Auth would
    // otherwise believe x-forwarded-for, which anyone can send, and the rate limit could be walked around by changing it.
    advanced: { ipAddress: { ipAddressHeaders: options.ipHeader ? [options.ipHeader] : [] } },
    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.context.returned instanceof APIError) return; // nothing changed
        const body = ctx.body as { revokeOtherSessions?: boolean } | undefined;
        const who = ctx.context.newSession?.user ?? ctx.context.session?.user;
        if (!who) return;

        // Ending the other logins has to end a `track login` that was approved but not collected yet as well, or it
        // would still turn into a fresh 180 day login after the person cleaned up (Better Auth only deletes sessions).
        const endsOtherLogins =
          ctx.path === "/revoke-other-sessions" ||
          ctx.path === "/revoke-sessions" ||
          (ctx.path === "/change-password" && body?.revokeOtherSessions === true);
        if (endsOtherLogins) db.delete(deviceCode).where(eq(deviceCode.userId, who.id)).run();

        if (ctx.path !== "/change-password" || !options.onPasswordChanged) return;
        // Not awaited, and its failure is only logged: the password is changed either way.
        // (An async wrapper, so a callback that throws before returning a promise is caught as well: the password
        // is already changed, and the request must not turn into an error.)
        (async () => options.onPasswordChanged?.({ to: who.email, name: who.name || who.email }))().catch(
          (e: unknown) => {
            console.error(`password-changed mail to …@${who.email.split("@")[1]} failed:`, redact(e));
          },
        );
      }),
      before: createAuthMiddleware(async (ctx) => {
        // A device's token is for syncing, not for running the account: with it alone nobody can list the owner's
        // sessions (their tokens), or approve new device logins that would outlive revoking this one.
        const authorization = ctx.headers?.get("authorization");
        if (authorization && /^Bearer\s/i.test(authorization) && !BEARER_PATHS.has(ctx.path))
          throw new APIError("FORBIDDEN", { message: "A device login can only sync, sign out and say who it is." });
        if (ctx.path === "/sign-up/email" && options.setupCode && userCount(db) === 0) {
          const given = ctx.headers?.get("x-track-setup-code") ?? "";
          if (!sameSecret(given, options.setupCode))
            throw new APIError("FORBIDDEN", { message: "Enter the setup code from the server's log." });
        }
        // Better Auth takes any name and any picture the person sends: keep names sensible (they end up in pages and
        // mail subjects), and pictures out (nothing shows them).
        if (ctx.path === "/sign-up/email" || ctx.path === "/update-user") {
          const name = ctx.body?.name;
          if (name !== undefined && !goodName(name))
            throw new APIError("BAD_REQUEST", {
              message: "Use a name of 1 to 100 characters, without control characters or spaces around it.",
            });
        }
        if (ctx.path === "/update-user" && ctx.body?.image !== undefined && ctx.body.image !== null)
          throw new APIError("BAD_REQUEST", { message: "Profile pictures aren't supported." });
        // The same answer for every way an invitation can be wrong (unknown, used, expired, another email).
        if (ctx.path === "/sign-up/email" && userCount(db) > 0 && !invitationFor(ctx.headers, ctx.body?.email))
          throw new APIError("FORBIDDEN", {
            message: "Sign-up is by invitation. Ask the owner for an invitation link.",
          });
      }),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (created, ctx) => {
            if (userCount(db) > 0 && !invitationFor(ctx?.headers, created.email))
              throw new APIError("FORBIDDEN", {
                message: "Sign-up is by invitation. Ask the owner for an invitation link.",
              });
          },
          after: async (created, ctx) => {
            if (userCount(db) === 1) return void (await options.onOwnerCreated?.(created.id));
            const invited = invitationFor(ctx?.headers, created.email);
            // The invitation was canceled or replaced since the gate: an account that is no member could never be
            // removed or re-invited, so it is not kept.
            if (!invited || !acceptInvitation(invited.id, created.id, db)) {
              db.delete(user).where(eq(user.id, created.id)).run();
              throw new APIError("FORBIDDEN", { message: "That invitation is no longer valid." });
            }
          },
        },
      },
    },
    plugins: [
      bearer(),
      deviceAuthorization({ verificationUri: "/device", interval: options.deviceInterval ?? "5s" }),
      ...(options.plugins ?? []),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
