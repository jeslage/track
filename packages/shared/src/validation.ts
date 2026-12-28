import { MAX_NOTES_LENGTH } from "@track/core/pure";

// The zod schemas in `lib/schemas.ts` are shared by the browser and the server and have no language of their own: each
// message is a key into the `validation` messages ("validation.chooseClient"). It becomes text where it is shown, with
// this function, so a person sees it in their language. Anything that isn't a key (a message from core, zod's own)
// is shown as it is.

const PREFIX = "validation.";

/** The values the messages' placeholders need. */
const VALUES = { max: MAX_NOTES_LENGTH };

export function validationText(t: (key: string, values?: Record<string, string | number>) => string, message: string) {
  return message.startsWith(PREFIX) ? t(message.slice(PREFIX.length), VALUES) : message;
}
