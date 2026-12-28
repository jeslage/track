// Pinned projects: the projects a person wants one click away on the dashboard. Pure (no imports, no db), shared by the
// server and the browser. They are stored by project id (a key changes when a client code is renamed) as a JSON list, in
// the order they were pinned.

/** Local mode (no accounts): the one list of this machine, in the database's `meta` table. */
export const PINNED_META_KEY = "display.pinned";
/** More pins than this stops being a shortcut. */
export const MAX_PINNED = 12;

/** A stored string (JSON), null or garbage → a clean list: strings only, no repeats, at most `MAX_PINNED`. */
export function parsePinned(raw: unknown): string[] {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const id of value) {
    if (typeof id !== "string" || !id || id.length > 64 || out.includes(id)) continue;
    out.push(id);
    if (out.length === MAX_PINNED) break;
  }
  return out;
}

/** Pins the project, or unpins it when it is pinned. A new pin past the limit is refused (the same list comes back). */
export function togglePin(list: readonly string[], id: string): string[] {
  if (list.includes(id)) return list.filter((x) => x !== id);
  if (list.length >= MAX_PINNED) return [...list];
  return [...list, id];
}
