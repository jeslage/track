// Pure: where to send someone back to after login.

/** A relative path that is safe to redirect to (never another site, never a protocol trick); "/" otherwise. */
export function safeNext(value: string | string[] | undefined): string {
  const next = Array.isArray(value) ? value[0] : value;
  return next?.startsWith("/") && !next.startsWith("//") && !next.includes("\\") && !/[\r\n]/.test(next) ? next : "/";
}
