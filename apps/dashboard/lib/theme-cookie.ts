// Shared by the server: the theme last chosen in this browser. It styles pages with no signed-in account (/login) and
// is the fallback while an account has none stored.

export const THEME_COOKIE = "theme";
/** Local mode (no accounts): the one theme of this machine, in the database's `meta` table. */
export const THEME_META_KEY = "display.theme";
