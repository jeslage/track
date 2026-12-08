import { getRequestConfig } from "next-intl/server";
import { DEFAULT_LOCALE, resolveLocale } from "@/lib/locales";
import { NAMESPACES } from "@/lib/message-namespaces";
import { currentLocale } from "@/lib/session";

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

export default getRequestConfig(async () => {
  const locale = resolveLocale(await currentLocale());
  const english = await load(DEFAULT_LOCALE);
  return { locale, messages: locale === DEFAULT_LOCALE ? english : merge(english, await load(locale)) };
});
