// The messages are the dashboard's (same files, same ICU format), merged per language: a missing German key falls back
// to English, like the Next app does.
type Messages = Record<string, Record<string, unknown>>;

const files = import.meta.glob("@dashboard-messages/*/*.json", { eager: true, import: "default" }) as Record<
  string,
  Record<string, unknown>
>;

function merge(base: Record<string, unknown>, over: Record<string, unknown>): Record<string, unknown> {
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) {
    const b = out[k];
    out[k] =
      v && typeof v === "object" && b && typeof b === "object"
        ? merge(b as Record<string, unknown>, v as Record<string, unknown>)
        : v;
  }
  return out;
}

const byLocale = new Map<string, Messages>();
for (const [path, content] of Object.entries(files)) {
  const [, locale, file] = /\/([a-z]+)\/([^/]+)\.json$/.exec(path) ?? [];
  if (!locale || !file) continue;
  const messages = byLocale.get(locale) ?? {};
  messages[file] = content;
  byLocale.set(locale, messages);
}

/** The messages for a language (English for any key it lacks). */
export function messagesFor(locale: string): Messages {
  const en = byLocale.get("en") ?? {};
  const other = byLocale.get(locale);
  if (!other || locale === "en") return en;
  return Object.fromEntries(
    Object.keys({ ...en, ...other }).map((ns) => [ns, merge(en[ns] ?? {}, other[ns] ?? {})]),
  ) as Messages;
}
