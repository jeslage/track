import { expect, test } from "bun:test";
import { DELETE_PROJECT_PHRASE as corePhrase } from "@track/core";
import { DELETE_PROJECT_PHRASE, deleteProjectInput, isDeleteProjectPhrase } from "@/lib/schemas";

test("the client-side phrase equals core's", () => {
  expect(DELETE_PROJECT_PHRASE).toBe(corePhrase);
});

test("deleting a project with its entries needs the typed phrase", () => {
  const base = { id: "p1", withEntries: true };
  expect(deleteProjectInput.safeParse({ ...base, confirm: "" }).success).toBe(false);
  expect(deleteProjectInput.safeParse({ ...base, confirm: "delete" }).success).toBe(false);
  expect(deleteProjectInput.safeParse({ ...base, confirm: " Delete Project " }).success).toBe(true);
  // without entries nothing needs typing
  expect(deleteProjectInput.safeParse({ id: "p1", withEntries: false, confirm: "" }).success).toBe(true);
  const bad = deleteProjectInput.safeParse({ ...base, confirm: "no" });
  expect(!bad.success && bad.error.issues[0]?.path).toEqual(["confirm"]);
  expect(isDeleteProjectPhrase("DELETE PROJECT")).toBe(true);
});
