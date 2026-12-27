import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { TrackError } from "@track/core";
import { errorText } from "../lib/error-text";
import { translatorFor } from "../lib/messages";

const root = join(import.meta.dir, "..", "..", "..", "packages");

/** Every `code: "area.name"` a rule in core, auth or api throws with. */
function thrownCodes(): Set<string> {
  const codes = new Set<string>(["entry.notFound", "timer.notFound"]); // built from a template in entries.ts
  for (const sub of ["core/src", "auth/src", "api/src", "api/src/commands"]) {
    const dir = join(root, sub);
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".ts"))) {
      for (const m of readFileSync(join(dir, file), "utf8").matchAll(/code: "([a-z]+\.[A-Za-z]+)"/g))
        codes.add(m[1] as string);
    }
  }
  return codes;
}

test("every code a rule throws has a message, in every language", async () => {
  const codes = thrownCodes();
  expect(codes.size).toBeGreaterThan(40);
  for (const locale of ["en", "de"]) {
    const t = (await translatorFor(locale))("errors");
    for (const code of codes) expect(t.has(code)).toBe(true);
    for (const permission of ["entry:track", "project:create", "org:update"])
      expect(t.has(`permissions.${permission}`)).toBe(true);
  }
});

test("a rule is worded by its code, with its params, in the person's language", async () => {
  const de = (await translatorFor("de"))("errors");
  const en = (await translatorFor("en"))("errors");
  const taken = new TrackError("A project called 'Site' already exists.", {
    code: "project.nameTaken",
    params: { name: "Site" },
  });
  expect(errorText(en, taken)).toBe("A project called 'Site' already exists.");
  expect(errorText(de, taken)).toBe("Ein Projekt mit dem Namen „Site“ gibt es schon.");
  const entries = new TrackError("x", { code: "project.hasEntries", params: { name: "Site", count: 1 } });
  expect(errorText(de, entries)).toContain("1 Zeiteintrag.");
});

test("a permission names its action", async () => {
  const de = (await translatorFor("de"))("errors");
  const denied = new TrackError("You don't have permission to create projects.", {
    code: "permission.denied",
    params: { permission: "project:create" },
  });
  expect(errorText(de, denied)).toBe("Du hast keine Berechtigung, Projekte anzulegen.");
});

test("no code, or a code nobody translated, keeps the English message", async () => {
  const de = (await translatorFor("de"))("errors");
  expect(errorText(de, new TrackError("Something plain."))).toBe("Something plain.");
  expect(errorText(de, new TrackError("Made up.", { code: "nothing.here" }))).toBe("Made up.");
});
