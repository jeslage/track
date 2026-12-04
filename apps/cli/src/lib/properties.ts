import { type Property, parseProperty } from "@track/core";
import { fail } from "./ui";

/** Every value of a repeatable flag (`--prop a=1 --prop=b=2`): citty itself keeps only the last one. */
export function flagValues(rawArgs: readonly string[], name: string): string[] {
  const values: string[] = [];
  for (let i = 0; i < rawArgs.length; i++) {
    const arg = rawArgs[i] as string;
    if (arg === "--") break;
    if (arg === `--${name}`) {
      const next = rawArgs[i + 1];
      if (next !== undefined) values.push(next);
      i++;
    } else if (arg.startsWith(`--${name}=`)) values.push(arg.slice(name.length + 3));
  }
  return values;
}

/** `--prop key=value` values → pairs. */
export function propsFromFlags(list: readonly string[]): Property[] {
  return list.map((text) => {
    const pair = parseProperty(text);
    if (!pair?.key) return fail(`Can't read '${text}'. Write it as key=value, e.g. --prop ticket=PRJ-12.`);
    return pair;
  });
}

/** Sets (or replaces, ignoring case) the given pairs on `current`, then drops the keys in `remove`. */
export function changeProperties(current: readonly Property[], set: Property[], remove: readonly string[]): Property[] {
  const result = [...current];
  for (const pair of set) {
    const at = result.findIndex((p) => p.key.toLowerCase() === pair.key.toLowerCase());
    if (at >= 0) result[at] = pair;
    else result.push(pair);
  }
  const gone = new Set(remove.map((k) => k.trim().toLowerCase()));
  return result.filter((p) => !gone.has(p.key.toLowerCase()));
}

export const PROP_HELP = "Property key=value, e.g. ticket=PRJ-12 or docs=https://… (repeatable; replaces the same key)";
export const UNPROP_HELP = "Remove the property with this key (repeatable)";
