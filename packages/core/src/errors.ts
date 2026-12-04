import { cleanNotes, cleanProperties, MAX_NOTES_LENGTH, type Property, propertiesError } from "./pure";

/** A rule the user broke (bad times, unknown project, …). Apps show `message`; anything else is a bug. */
export class TrackError extends Error {
  override name = "TrackError";
}

/** Cleans a list of properties and throws a `TrackError` saying what is wrong with it. */
export function checkedProperties(input: readonly Property[] | null | undefined): Property[] {
  const list = cleanProperties(input);
  const problem = propertiesError(list);
  if (problem) throw new TrackError(problem);
  return list;
}

/** Notes as stored (trimmed, null when empty); throws a `TrackError` when they are too long. */
export function checkedNotes(input: string | null | undefined): string | null {
  const notes = cleanNotes(input);
  if (notes && notes.length > MAX_NOTES_LENGTH)
    throw new TrackError(`Keep the notes under ${MAX_NOTES_LENGTH.toLocaleString("en-US")} characters.`);
  return notes;
}
