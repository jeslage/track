import { expect, test } from "bun:test";
import { decodeParam } from "../lib/params";

test("decodeParam decodes escapes and answers null for a malformed one", () => {
  expect(decodeParam("MA-1")).toBe("MA-1");
  expect(decodeParam("a%20b")).toBe("a b");
  expect(decodeParam("%")).toBeNull();
  expect(decodeParam("%E0%A4%A")).toBeNull();
});
