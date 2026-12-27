import { expect, test } from "bun:test";
import { deleteProjectInput } from "../src/schemas";

// Whether the phrase is needed depends on the entry count, so the action decides, not the schema.
test("deleting takes an id, an optional merge target and the typed text", () => {
  expect(deleteProjectInput.safeParse({ id: "p1", mergeInto: "", confirm: "" }).success).toBe(true);
  expect(deleteProjectInput.safeParse({ id: "p1", mergeInto: "p2", confirm: "" }).success).toBe(true);
  expect(deleteProjectInput.safeParse({ id: "", mergeInto: "", confirm: "" }).success).toBe(false);
});
