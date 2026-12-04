import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { createClient, updateClient } = await import("../src/clients");
const { createProject, updateProject } = await import("../src/projects");
const { TrackError } = await import("../src/errors");
const { cleanProperties, parseProperty, propertiesError, propertyHref } = await import("../src/pure");

test("empty rows are dropped, the rest trimmed, order kept", () => {
  expect(
    cleanProperties([
      { key: " ticket ", value: " PRJ-1 " },
      { key: "", value: "" },
      { key: "docs", value: "" },
    ]),
  ).toEqual([
    { key: "ticket", value: "PRJ-1" },
    { key: "docs", value: "" },
  ]);
});

test("a property needs a name, names are unique ignoring case, lengths are capped", () => {
  expect(propertiesError([{ key: "a", value: "1" }])).toBeUndefined();
  expect(propertiesError([{ key: "", value: "1" }])).toContain("needs a name");
  expect(
    propertiesError([
      { key: "Ticket", value: "1" },
      { key: "ticket", value: "2" },
    ]),
  ).toContain("two properties");
  expect(propertiesError([{ key: "k".repeat(51), value: "" }])).toContain("name");
  expect(propertiesError([{ key: "k", value: "v".repeat(501) }])).toContain("value");
  expect(propertiesError(Array.from({ length: 31 }, (_, i) => ({ key: `k${i}`, value: "" })))).toContain("at most");
});

test("key=value splits at the first equals sign", () => {
  expect(parseProperty("docs=https://x.io/a?b=c")).toEqual({ key: "docs", value: "https://x.io/a?b=c" });
  expect(parseProperty("novalue")).toBeUndefined();
});

test("only web and mail links become links", () => {
  expect(propertyHref("https://x.io/a")).toBe("https://x.io/a");
  expect(propertyHref("mailto:a@b.io")).toBe("mailto:a@b.io");
  for (const v of ["javascript:alert(1)", "data:text/html,x", "PRJ-12", "https://a b", ""])
    expect(propertyHref(v)).toBeNull();
});

test("clients and projects store, replace and clear properties", () => {
  const client = createClient({ name: "Acme", properties: [{ key: " crm ", value: "4711" }] });
  expect(client.properties).toEqual([{ key: "crm", value: "4711" }]);
  expect(updateClient(client.id, { notes: "x" }).properties).toEqual([{ key: "crm", value: "4711" }]);
  expect(updateClient(client.id, { properties: [] }).properties).toEqual([]);
  expect(() => updateClient(client.id, { properties: [{ key: "", value: "x" }] })).toThrow(TrackError);

  const project = createProject({ name: "Site", clientId: client.id });
  expect(project.properties).toEqual([]);
  const set = updateProject(project.id, { properties: [{ key: "ticket", value: "https://jira/PRJ-1" }] });
  expect(set.properties).toEqual([{ key: "ticket", value: "https://jira/PRJ-1" }]);
  expect(updateProject(project.id, { name: "Site 2" }).properties).toHaveLength(1);
  expect(() =>
    createProject({
      name: "Bad",
      properties: [
        { key: "a", value: "1" },
        { key: "A", value: "2" },
      ],
    }),
  ).toThrow(TrackError);
});
