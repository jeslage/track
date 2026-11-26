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
