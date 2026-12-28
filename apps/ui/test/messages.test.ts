import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { LOCALES } from "@track/shared/locales";
import { namespaces } from "./translator";

const NAMESPACES = namespaces("en");

type Tree = { [key: string]: string | Tree };

function leaves(tree: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(tree)) {
    if (typeof v === "string") out.set(prefix + k, v);
    else for (const [kk, vv] of leaves(v, `${prefix}${k}.`)) out.set(kk, vv);
  }
  return out;
}

async function load(code: string): Promise<Map<string, string>> {
  const all = new Map<string, string>();
  for (const ns of NAMESPACES) {
    const tree = (await import(`../messages/${code}/${ns}.json`)).default as Tree;
    for (const [k, v] of leaves(tree, `${ns}.`)) all.set(k, v);
  }
  return all;
}

/** The ICU arguments of a message: `{name}` and the argument of plural/select blocks. */
const args = (m: string) => [...m.matchAll(/\{\s*(\w+)\s*[,}]/g)].map((x) => x[1]).sort();

describe("messages", () => {
  test("every language folder holds exactly the namespaces", () => {
    for (const { code } of LOCALES) {
      const files = readdirSync(join(import.meta.dir, "..", "messages", code)).map((f) => f.replace(/\.json$/, ""));
      expect(files.sort()).toEqual([...NAMESPACES].sort());
    }
  });

  for (const { code } of LOCALES.filter((l) => l.code !== "en")) {
    test(`${code} has the keys and placeholders of en`, async () => {
      const source = await load("en");
      const other = await load(code);
      expect([...other.keys()].sort()).toEqual([...source.keys()].sort());
      for (const [key, text] of source) expect(args(other.get(key) ?? "")).toEqual(args(text));
    });
  }
});
