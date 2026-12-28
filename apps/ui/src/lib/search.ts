/**
 * The URL's query as plain strings, like the Next dashboard's `searchParams`: a client code such as `123` must stay a
 * string, not become a number (TanStack's default parses values as JSON). The zod schemas of `@track/shared` read it.
 */
export const parseSearch = (search: string): Record<string, string> =>
  Object.fromEntries(new URLSearchParams(search.startsWith("?") ? search.slice(1) : search));

export const stringifySearch = (search: Record<string, unknown>): string => {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(search)) if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  const s = qs.toString();
  return s ? `?${s}` : "";
};

/** A route's `validateSearch` that keeps the query as plain strings; each page reads it with its own schema. */
export const stringSearch = (raw: Record<string, unknown>): Record<string, string> =>
  Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, String(v)]));
