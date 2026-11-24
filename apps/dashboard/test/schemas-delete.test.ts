import { expect, test } from "bun:test";
import { DELETE_PROJECT_PHRASE as corePhrase } from "@track/core";
import { DELETE_PROJECT_PHRASE, deleteProjectInput, isDeleteProjectPhrase } from "@/lib/schemas";

test("the client-side phrase equals core's", () => {
  expect(DELETE_PROJECT_PHRASE).toBe(corePhrase);
});

test("the phrase ignores case and surrounding spaces", () => {
  expect(isDeleteProjectPhrase(" Delete Project ")).toBe(true);
  expect(isDeleteProjectPhrase("delete")).toBe(false);
  expect(isDeleteProjectPhrase("")).toBe(false);
});

// Whether the phrase is needed depends on the entry count, so the action decides, not the schema.
test("deleting takes an id, an optional merge target and the typed text", () => {
  expect(deleteProjectInput.safeParse({ id: "p1", mergeInto: "", confirm: "" }).success).toBe(true);
  expect(deleteProjectInput.safeParse({ id: "p1", mergeInto: "p2", confirm: "" }).success).toBe(true);
  expect(deleteProjectInput.safeParse({ id: "", mergeInto: "", confirm: "" }).success).toBe(false);
});
