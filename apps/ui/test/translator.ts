// A translator for tests, built straight from messages/<language>/<namespace>.json (the app loads the same files with
// Vite's glob), with English filling the gaps like the app does.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createTranslator } from "use-intl";

type Tree = Record<string, unknown>;
const root = join(import.meta.dir, "..", "messages");

export const namespaces = (locale: string) =>
  readdirSync(join(root, locale))
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.replace(/\.json$/, ""))
    .sort();

const read = (locale: string): Record<string, Tree> =>
  Object.fromEntries(
    namespaces(locale).map((ns) => [ns, JSON.parse(readFileSync(join(root, locale, `${ns}.json`), "utf8")) as Tree]),
  );

const merge = (base: Tree, over: Tree): Tree => {
  const out: Tree = { ...base };
  for (const [k, v] of Object.entries(over)) {
    const b = out[k];
    out[k] = v && typeof v === "object" && b && typeof b === "object" ? merge(b as Tree, v as Tree) : v;
  }
  return out;
};

export type Translate = ((key: string, values?: Record<string, string | number>) => string) & {
  has: (key: string) => boolean;
};

/** `translatorFor("de")("errors")("project.nameTaken", { name })`. */
export function translatorFor(locale: string): (namespace: string) => Translate {
  const en = read("en");
  const messages = locale === "en" ? en : merge(en, read(locale));
  return (namespace) =>
    createTranslator({ locale, messages: messages as never, namespace: namespace as never }) as unknown as Translate;
}
