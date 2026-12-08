// Dashboard languages (Settings > Preferences). Pure: no db, no server-only, safe in the browser.
// Adding a language: add it to LOCALES and write messages/<code>.json.

/** `name` is the language's own name, shown in the picker. */
export type Locale = { code: string; name: string };

export const DEFAULT_LOCALE = "en";

export const LOCALES: readonly Locale[] = [
  { code: "en", name: "English" },
  { code: "de", name: "Deutsch" },
];

export function isLocale(code: unknown): code is string {
  return typeof code === "string" && LOCALES.some((l) => l.code === code);
}

/** The `Intl` tag for a language: English dates keep their day-first en-GB form, the rest use the code itself. */
export const intlTag = (code: string): string => (code === "en" ? "en-GB" : code);

/** A known code, or the default. */
export function resolveLocale(code: unknown): string {
  return isLocale(code) ? code : DEFAULT_LOCALE;
}

/**
 * The best supported language for an `Accept-Language` header (`de-AT,de;q=0.9,en;q=0.8`): highest quality first,
 * a regional tag matches its base language. Undefined when nothing matches.
 */
export function negotiateLocale(header: string | null | undefined): string | undefined {
  if (!header) return undefined;
  const ranked = header
    .split(",")
    .map((part, index) => {
      const [tag = "", ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      const quality = q ? Number(q.slice(2)) : 1;
      return { base: tag.trim().toLowerCase().split("-")[0] ?? "", quality, index };
    })
    .filter((t) => t.base && t.base !== "*" && Number.isFinite(t.quality) && t.quality > 0)
    .sort((a, b) => b.quality - a.quality || a.index - b.index);
  return ranked.find((t) => isLocale(t.base))?.base;
}

/** The order of preference: what the person stored, this browser's last choice, the browser's languages, the default. */
export function pickLocale(stored: unknown, cookie: unknown, acceptLanguage: string | null | undefined): string {
  if (isLocale(stored)) return stored;
  if (isLocale(cookie)) return cookie;
  return negotiateLocale(acceptLanguage) ?? DEFAULT_LOCALE;
}
