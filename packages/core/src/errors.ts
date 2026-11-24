/** A rule the user broke (bad times, unknown project, …). Apps show `message`; anything else is a bug. */
export class TrackError extends Error {
  override name = "TrackError";
}

/** Tags from a comma separated string or a list: trimmed, no empties, no duplicates. */
export function normalizeTags(input: string | string[] | undefined | null): string[] {
  const list = typeof input === "string" ? input.split(",") : (input ?? []);
  return [...new Set(list.map((t) => t.trim()).filter(Boolean))];
}
