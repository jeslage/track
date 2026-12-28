// Pure: where to send someone back to after login.

const BASE = "http://placeholder.invalid";

/**
 * A path on this site that is safe to redirect to; "/" for anything else. Browsers drop tabs and newlines inside a URL,
 * so "/\t/evil.com" would become "//evil.com": any control character or space is refused, as are backslashes and
 * "//". As a last check the path has to resolve to this same origin.
 */
export function safeNext(value: string | string[] | undefined): string {
  const next = Array.isArray(value) ? value[0] : value;
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are exactly what is refused
  if (!next || !/^\/(?![/\\])/.test(next) || /[\x00-\x20\x7f\\]/.test(next)) return "/";
  try {
    return new URL(next, BASE).origin === BASE ? next : "/";
  } catch {
    return "/";
  }
}
