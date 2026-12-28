// Pure: the code a `track login` shows and the approval page asks for.

/** What a person types or pastes for a device code ("abcd-1234 ", "ABCD 1234") → "ABCD1234". */
export const cleanDeviceCode = (text: string) => text.replace(/[^A-Za-z0-9]/g, "").toUpperCase();

/** How many characters a device code has (Better Auth's default). */
export const DEVICE_CODE_LENGTH = 8;
