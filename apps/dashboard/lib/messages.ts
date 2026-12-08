import { createTranslator } from "next-intl";
import { DEFAULT_LOCALE, resolveLocale } from "@/lib/locales";
import { NAMESPACES } from "@/lib/message-namespaces";

type Messages = Record<string, unknown>;

/** `base` with every key `over` has; a missing translation falls back to English instead of showing a key. */
function merge(base: Messages, over: Messages): Messages {
  const out: Messages = { ...base };
  for (const [key, value] of Object.entries(over)) {
    const mine = out[key];
    out[key] =
      value && typeof value === "object" && mine && typeof mine === "object"
        ? merge(mine as Messages, value as Messages)
        : value;
  }
  return out;
}

async function load(locale: string): Promise<Messages> {
  const entries = await Promise.all(
    NAMESPACES.map(async (ns) => [ns, (await import(`../messages/${locale}/${ns}.json`)).default] as const),
  );
  return Object.fromEntries(entries);
}

/** Every namespace of a language, with English filling the gaps. */
export async function loadMessages(locale: string): Promise<Messages> {
  const code = resolveLocale(locale);
  const english = await load(DEFAULT_LOCALE);
  return code === DEFAULT_LOCALE ? english : merge(english, await load(code));
}

export type Translate = ((key: string, values?: Record<string, string | number>) => string) & {
  has: (key: string) => boolean;
};

/**
 * A translator for code that runs outside a render (server actions, route handlers), where `getTranslations` has no
 * request to read the language from: `const tr = await translatorFor(locale); tr("timer")("started")`.
 */
export async function translatorFor(locale: string): Promise<(namespace: string) => Translate> {
  const code = resolveLocale(locale);
  const messages = await loadMessages(code);
  return (namespace) =>
    createTranslator({ locale: code, messages, namespace, timeZone: "UTC" } as never) as unknown as Translate;
}
