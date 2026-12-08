import { cleanNotes, cleanProperties, MAX_NOTES_LENGTH, type Property, propertiesError } from "./pure";

/** A rule the user broke (bad times, unknown project, …). Apps show `message`; anything else is a bug. */
export class TrackError extends Error {
  override name = "TrackError";
  /** Which rule this is ("project.notFound"), for an app that shows the message in another language. */
  readonly code?: string;
  /** What the message says about this case (names, counts), for the translated message. */
  readonly params?: Readonly<Record<string, string | number>>;

  /** `message` is the English text (what the CLI prints); `detail` lets other apps translate it. */
  constructor(message: string, detail?: ErrorDetail) {
    super(message);
    this.code = detail?.code;
    this.params = detail?.params;
  }
}

export type ErrorDetail = { code: string; params?: Record<string, string | number> };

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
    throw new TrackError(`Keep the notes under ${MAX_NOTES_LENGTH.toLocaleString("en-US")} characters.`, {
      code: "notes.tooLong",
      params: { max: MAX_NOTES_LENGTH },
    });
  return notes;
}
