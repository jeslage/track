import { expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { detect, parseRemote, prettyName } from "../src/detect";

test("parseRemote handles ssh, https and aliases", () => {
  expect(parseRemote("git@github.com:acme/site.git")?.path).toBe("acme/site");
  expect(parseRemote("https://github.com/acme/site")?.path).toBe("acme/site");
  expect(parseRemote("git@github.com-work:acme/site.git")?.path).toBe("acme/site");
});

test("prettyName", () => {
  expect(prettyName("@acme/my-cool_site")).toBe("My Cool Site");
});

test("detect reads package.json and composer.json, falls back to the folder", async () => {
  const dir = mkdtempSync(join(tmpdir(), "track-"));
  expect((await detect(dir)).candidates.map((c) => c.source)).toEqual(["folder"]);
  writeFileSync(join(dir, "package.json"), '{"name":"@acme/web"}');
  writeFileSync(join(dir, "composer.json"), '{"name":"acme/php"}');
  const found = await detect(dir);
  expect(found.candidates.map((c) => c.value).slice(0, 2)).toEqual(["@acme/web", "acme/php"]);
});
