/** Remembers what the first read found: see `takeResetToken`. */
export type TokenMemo = { done: boolean; token: string | null };

/**
 * The one-time token of a reset link, from the address (`?token=`), or null when the address has none or carries an
 * error (Better Auth redirects with `?error=INVALID_TOKEN` for a used or expired link). The page removes the token
 * from the address bar right after reading it, and React (in development, always) runs an effect twice: the second
 * read must not find an empty address and call a good link broken. So the first answer is kept in `memo`.
 */
export function takeResetToken(search: string, memo: TokenMemo): string | null {
  if (!memo.done) {
    const params = new URLSearchParams(search);
    memo.token = params.get("error") ? null : params.get("token");
    memo.done = true;
  }
  return memo.token;
}
