/** How a sync server is configured. Phase 1: one shared secret and one user; real accounts come with auth. */
export type ServerConfig = {
  /** The bearer token clients send. */
  token: string;
  /** The one user of this server, whose entries every device syncs. */
  userId: string;
  orgId: string | null;
};

export const MIN_TOKEN_LENGTH = 16;

/**
 * `TRACK_SERVER_TOKEN` (required, at least 16 characters: generate one with `openssl rand -hex 32`),
 * `TRACK_SERVER_USER` (default `owner`) and `TRACK_SERVER_ORG` (default none).
 * Returns undefined when no token is set, i.e. this process is not a sync server.
 */
export function serverConfigFromEnv(env: Record<string, string | undefined> = process.env): ServerConfig | undefined {
  const token = env.TRACK_SERVER_TOKEN?.trim();
  if (!token) return undefined;
  if (token.length < MIN_TOKEN_LENGTH)
    throw new Error(
      `TRACK_SERVER_TOKEN is too short (at least ${MIN_TOKEN_LENGTH} characters). Try: openssl rand -hex 32`,
    );
  return { token, userId: env.TRACK_SERVER_USER?.trim() || "owner", orgId: env.TRACK_SERVER_ORG?.trim() || null };
}

/** Accounts mode (Better Auth): the server's address and secret, and what a reverse proxy needs. */
export type AuthConfig = {
  /** At least 32 random characters. */
  secret: string;
  /** Where people reach the server, e.g. https://track.example.com. */
  baseUrl: string;
  /** The header the reverse proxy puts the client's address in, for rate limiting (e.g. `x-forwarded-for`). */
  ipHeader?: string;
  /** How many reverse proxies stand in front (`TRACK_TRUSTED_PROXIES`); the client's address is then worked out from `x-forwarded-for`. */
  trustedProxies?: number;
  trustedOrigins?: string[];
  /** The code the first account needs; a random one is made (and shown in the log) when this is unset. */
  setupCode?: string;
};

export const MIN_SECRET_LENGTH = 32;

/** How a process behaves. Exactly one, picked by the environment. */
export type ServerMode =
  /** Nothing set: a normal local install, no login, no sync API. */
  | { mode: "local" }
  /** `TRACK_SERVER_TOKEN`: one shared secret, one user (phase 1's simple mode). */
  | { mode: "token"; config: ServerConfig }
  /** `BETTER_AUTH_SECRET`: accounts. `formerUsers` are the user ids data may carry from before, which the owner adopts. */
  | { mode: "auth"; config: AuthConfig; formerUsers: (string | null)[] };

/** `TRACK_TRUSTED_PROXIES`: how many reverse proxies stand in front (a whole number); unset means none. */
function trustedProxiesFromEnv(value: string | undefined): number | undefined {
  const text = value?.trim();
  if (!text) return undefined;
  if (!/^\d+$/.test(text) || Number(text) > 10)
    throw new Error(`TRACK_TRUSTED_PROXIES ('${text}') must be the number of reverse proxies in front, e.g. 1.`);
  return Number(text) || undefined;
}

/**
 * `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` turn on accounts (optionally `TRACK_TRUSTED_PROXIES`, `TRACK_TRUSTED_IP_HEADER` and
 * `TRACK_TRUSTED_ORIGINS`, comma separated). `TRACK_SERVER_TOKEN` is the simple shared-secret mode. Setting both is
 * a mistake and refused, so it is never unclear who may get in.
 */
export function serverModeFromEnv(env: Record<string, string | undefined> = process.env): ServerMode {
  const token = serverConfigFromEnv(env);
  const secret = env.BETTER_AUTH_SECRET?.trim();
  if (token && secret)
    throw new Error("Set either TRACK_SERVER_TOKEN (one shared secret) or BETTER_AUTH_SECRET (accounts), not both.");
  if (secret) {
    if (secret.length < MIN_SECRET_LENGTH)
      throw new Error(
        `BETTER_AUTH_SECRET is too short (at least ${MIN_SECRET_LENGTH} characters). Try: openssl rand -hex 32`,
      );
    const url = env.BETTER_AUTH_URL?.trim();
    if (!url)
      throw new Error("Set BETTER_AUTH_URL to the address people reach this server at, e.g. https://track.example.com");
    let origin: URL;
    try {
      origin = new URL(url);
    } catch {
      throw new Error(`BETTER_AUTH_URL ('${url}') isn't a web address.`);
    }
    if (origin.protocol !== "https:" && origin.protocol !== "http:")
      throw new Error(`BETTER_AUTH_URL ('${url}') isn't a web address.`);
    const origins = env.TRACK_TRUSTED_ORIGINS?.split(",")
      .map((o) => o.trim())
      .filter(Boolean);
    return {
      mode: "auth",
      config: {
        secret,
        baseUrl: url.replace(/\/+$/, ""),
        ipHeader: env.TRACK_TRUSTED_IP_HEADER?.trim() || undefined,
        trustedProxies: trustedProxiesFromEnv(env.TRACK_TRUSTED_PROXIES),
        trustedOrigins: origins?.length ? origins : undefined,
        setupCode: env.TRACK_SETUP_CODE?.trim() || undefined,
      },
      formerUsers: [null, env.TRACK_SERVER_USER?.trim() || "owner"],
    };
  }
  return token ? { mode: "token", config: token } : { mode: "local" };
}
