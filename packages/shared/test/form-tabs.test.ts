import { expect, test } from "bun:test";
import { firstTabWithError, tabsWithErrors } from "../src/form-tabs";

const tabOf = (f: string) => ({ name: "general", rate: "billing", properties: "properties" })[f] as string | undefined;

test("tabsWithErrors maps fields (and nested paths) to their tabs", () => {
  expect([...tabsWithErrors(["rate", "properties.0.key", "unknown"], tabOf)].sort()).toEqual(["billing", "properties"]);
  expect(tabsWithErrors([], tabOf).size).toBe(0);
});

test("firstTabWithError follows the display order, not the order of the errors", () => {
  const order = ["general", "billing", "properties"] as const;
  expect(firstTabWithError(order, ["properties", "rate"], tabOf)).toBe("billing");
  expect(firstTabWithError(order, ["name", "rate"], tabOf)).toBe("general");
  expect(firstTabWithError(order, [], tabOf)).toBeUndefined();
});
