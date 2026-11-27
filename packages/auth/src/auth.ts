import { createHash, timingSafeEqual } from "node:crypto";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { account, type Db, deviceCode, getDb, session, user, verification } from "@track/db";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { bearer, deviceAuthorization } from "better-auth/plugins";
import { asc, count, eq } from "drizzle-orm";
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
  /** How often a CLI may poll while waiting for approval. Tests shorten it. */
  deviceInterval?: `${number}s`;
  /** More plugins, e.g. Next's `nextCookies()`, which has to come last. */
  plugins?: Parameters<typeof betterAuth>[0]["plugins"];
  db?: Db;
};

const DAY = 60 * 60 * 24;

/** What a device's bearer token may do on /api/auth: end its own login, and ask who it is. Everything else is the browser's. */
const BEARER_PATHS = new Set(["/sign-out", "/get-session"]);

const digest = (value: string) => createHash("sha256").update(value).digest();
const sameSecret = (given: string, expected: string) => timingSafeEqual(digest(given), digest(expected));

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
    emailAndPassword: { enabled: true },
    session: { expiresIn: 180 * DAY, updateAge: DAY }, // a CLI isn't logged out weekly; revoke it from the devices page
    rateLimit: {
      enabled: true, // also outside production
      window: 60,
      max: 100,
      customRules: { "/sign-in/email": { window: 60, max: 5 }, "/sign-up/email": { window: 60, max: 5 } },
    },
    // The client's address comes from the one header the reverse proxy sets, or from nowhere: Better Auth would
    // otherwise believe x-forwarded-for, which anyone can send, and the rate limit could be walked around by changing it.
    advanced: { ipAddress: { ipAddressHeaders: options.ipHeader ? [options.ipHeader] : [] } },
    hooks: {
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
