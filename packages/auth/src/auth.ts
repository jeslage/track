import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { account, type Db, deviceCode, getDb, session, user, verification } from "@track/db";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { bearer, deviceAuthorization } from "better-auth/plugins";
import { and, asc, count, desc, eq, gt, like, ne } from "drizzle-orm";
import { CLIENT_IP_HEADER, withClientIp } from "./client-ip";
import { acceptInvitation, INVITATION_HEADER, pendingInvitation } from "./org";
import { hashSessionTokens, hashStoredSessionTokens } from "./session-hash";

export type AuthOptions = {
  /** At least 32 random characters (`openssl rand -hex 32`). */
  secret: string;
  /** The public address of the server, e.g. https://track.example.com. Cookies, redirects and origin checks use it. */
  baseUrl: string;
  /** More origins allowed to call the auth endpoints, besides `baseUrl`. */
  trustedOrigins?: string[];
  /** The one header your reverse proxy sets to the client's address (e.g. `cf-connecting-ip`), for rate limiting. */
  ipHeader?: string;
  /**
   * How many reverse proxies stand in front of the server (1 for one Traefik or nginx). The client's address is then
   * the one the outermost of them appended to `x-forwarded-for` (or to `ipHeader`, if that is a list), not the first
   * entry, which the client can write itself.
   */
  trustedProxies?: number;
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

const RESET_MARK = (userId: string) => `reset-mail:${userId}`;

/**
 * Lets one reset mail through per person every two minutes, so nobody can mail-bomb an address by asking over and
 * over. The mark is written only for a mail that goes out, in the same transaction that checks it: a request that is
 * held back doesn't renew the wait (or anyone could keep a person from ever getting a mail), and two requests at once
 * can't both be held back, or both go out. `since` says when the last one went out.
 */
export function reserveResetMail(userId: string, db: Db = getDb()): { ok: true } | { ok: false; since: Date } {
  return db.transaction((tx) => {
    const recent = tx
      .select({ at: verification.createdAt })
      .from(verification)
      .where(
        and(
          eq(verification.identifier, RESET_MARK(userId)),
          gt(verification.createdAt, new Date(Date.now() - RESET_MAIL_GAP_MS)),
        ),
      )
      .get();
    if (recent) return { ok: false as const, since: recent.at };
    tx.delete(verification)
      .where(eq(verification.identifier, RESET_MARK(userId)))
      .run();
    const now = new Date();
    tx.insert(verification)
      .values({
        id: randomUUID(),
        identifier: RESET_MARK(userId),
        value: userId,
        expiresAt: new Date(now.getTime() + RESET_MAIL_GAP_MS),
        createdAt: now,
        updatedAt: now,
      })
      .run();
    return { ok: true as const };
  });
}

/** A mail that couldn't be sent doesn't hold the person back: they can ask again at once. */
export function releaseResetMail(userId: string, db: Db = getDb()) {
  db.delete(verification)
    .where(eq(verification.identifier, RESET_MARK(userId)))
    .run();
}

/** How soon another reset mail may go out, as a time. */
export const resetMailRetryAt = (since: Date) => new Date(since.getTime() + RESET_MAIL_GAP_MS);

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
  hashStoredSessionTokens(db); // sessions from before tokens were hashed keep working
  const proxies = options.trustedProxies ?? 0;
  if (!Number.isInteger(proxies) || proxies < 0) throw new Error("trustedProxies must be a whole number, 0 or more");
  /** The pending invitation this sign-up carries, if its email is the one invited. */
  const invitationFor = (headers: Headers | undefined, email: unknown) => {
    const id = headers?.get(INVITATION_HEADER);
    const found = id ? pendingInvitation(id, db) : undefined;
    return found && typeof email === "string" && found.email === email.trim().toLowerCase() ? found : undefined;
  };
  const auth = betterAuth({
    secret: options.secret,
    baseURL: options.baseUrl,
    trustedOrigins: options.trustedOrigins,
    // The adapter awaits our synchronous drizzle driver, which works; transactions stay off (its default), because
    // it would hand an async function to the sync driver's transaction.
    // Session tokens are stored hashed (see session-hash.ts).
    database: (o) =>
      hashSessionTokens(
        drizzleAdapter(db, { provider: "sqlite", schema: { user, session, account, verification, deviceCode } })(o),
      ),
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
          const gate = reserveResetMail(who.id, db);
          if (!gate.ok) {
            // nobody is going to get this token: don't leave a working link lying around
            db.delete(verification)
              .where(eq(verification.identifier, `reset-password:${token}`))
              .run();
            return;
          }
          // Not awaited: a known address would otherwise answer slower than an unknown one, which tells which
          // addresses have accounts. A failure is logged without the address's local part or the link, and lets
          // them ask again at once.
          options.sendResetPassword?.({ to: who.email, name: who.name || who.email, url }).catch((e: unknown) => {
            releaseResetMail(who.id, db);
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
      },
    },
    // The client's address comes from the one header the reverse proxy sets, or from nowhere: Better Auth would
    // otherwise believe x-forwarded-for, which anyone can send, and the rate limit could be walked around by changing it.
    // With a proxy count the address is worked out by us (`withClientIp` below) and handed over in one header of ours.
    advanced: {
      ipAddress: {
        ipAddressHeaders: proxies ? [CLIENT_IP_HEADER] : options.ipHeader ? [options.ipHeader] : [],
      },
    },
    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.context.returned instanceof APIError) return; // nothing changed
        // Ending the other logins has to end a `track login` that was approved but not collected yet as well, or it
        // would still turn into a fresh 180 day login after the person cleaned up (Better Auth only deletes sessions).
        if (ctx.path !== "/revoke-other-sessions" && ctx.path !== "/revoke-sessions") return;
        const who = ctx.context.session?.user;
        if (who) db.delete(deviceCode).where(eq(deviceCode.userId, who.id)).run();
      }),
      before: createAuthMiddleware(async (ctx) => {
        // A password is never changed from a signed-in session, so a hijacked session can't change it: the only way is
        // the link mailed to the account's address (the reset flow), or one the server's operator makes by hand.
        if (ctx.path === "/change-password")
          throw new APIError("FORBIDDEN", {
            message: "Passwords are changed with a link we email you: use Change password in Settings.",
          });
        // A device's token is for syncing, not for running the account: with it alone nobody can list the owner's
        // sessions (their tokens), or approve new device logins that would outlive revoking this one.
        const authorization = ctx.headers?.get("authorization");
        if (authorization && /^Bearer\s/i.test(authorization) && !BEARER_PATHS.has(ctx.path))
          throw new APIError("FORBIDDEN", { message: "A device login can only sync, sign out and say who it is." });
        // Better Auth ends "the other sessions" by comparing their tokens with this one's, which no longer works when a
        // listing holds hashes (it would end this login too): do it by id. Same effect, including the uncollected codes.
        if (ctx.path === "/revoke-other-sessions") {
          const current = await getSessionFromCtx(ctx);
          if (!current) throw new APIError("UNAUTHORIZED", { message: "Unauthorized" });
          db.transaction((tx) => {
            tx.delete(session)
              .where(and(eq(session.userId, current.user.id), ne(session.id, current.session.id)))
              .run();
            tx.delete(deviceCode).where(eq(deviceCode.userId, current.user.id)).run();
          });
          return ctx.json({ status: true });
        }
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
  if (proxies) {
    const handle = auth.handler;
    auth.handler = (request) => handle(withClientIp(request, options.ipHeader ?? "x-forwarded-for", proxies));
  }
  return auth;
}

export type Auth = ReturnType<typeof createAuth>;

/** One of a person's logins, as the devices page shows it. Never the token. */
export type LoginInfo = { id: string; userAgent: string | null; createdAt: Date; updatedAt: Date; expiresAt: Date };

/**
 * A person's own live logins (this browser, every machine that ran `track login`), newest activity first. Better
 * Auth's `listSessions` refuses a login older than a day (`SESSION_NOT_FRESH`), which would lock people with a
 * 180 day login out of the devices page, so this reads the table; the token is not selected, only ids.
 */
export function listLogins(userId: string, db: Db = getDb()): LoginInfo[] {
  return db
    .select({
      id: session.id,
      userAgent: session.userAgent,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      expiresAt: session.expiresAt,
    })
    .from(session)
    .where(and(eq(session.userId, userId), gt(session.expiresAt, new Date())))
    .orderBy(desc(session.updatedAt))
    .all();
}

/** Ends one login by its id (never by its token, which the database no longer holds). Whoever calls checks it is theirs. */
export function endSession(id: string, db: Db = getDb()) {
  db.delete(session).where(eq(session.id, id)).run();
}
