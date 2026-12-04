import { cleanProperties, type Property, propertiesError } from "./pure";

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
