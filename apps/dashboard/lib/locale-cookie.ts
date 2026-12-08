// Shared by the server: the language last chosen in this browser. It translates pages with no signed-in account
// (/login) and is the fallback while an account has none stored.

export const LOCALE_COOKIE = "locale";
/** Local mode (no accounts): the one language of this machine, in the database's `meta` table. */
export const LOCALE_META_KEY = "display.locale";
