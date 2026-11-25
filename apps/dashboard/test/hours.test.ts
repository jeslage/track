import { describe, expect, test } from "bun:test";
import { hoursInput, PLANNED_PATTERN, usageLevel } from "../lib/hours";
import { projectForm } from "../lib/schemas";

describe("planned hours", () => {
  test("pattern accepts hours, decimals, clock form and empty", () => {
    for (const ok of ["", "40", "7.5", "7,5", "7:30"]) expect(PLANNED_PATTERN.test(ok)).toBe(true);
    for (const bad of ["abc", "-2", "7:75", "1h30"]) expect(PLANNED_PATTERN.test(bad)).toBe(false);
  });
  test("hoursInput", () => {
    expect(hoursInput(450)).toBe("7:30");
    expect(hoursInput(6)).toBe("0:06");
    expect(hoursInput(2400)).toBe("40");
    expect(hoursInput(null)).toBe("");
  });
  test("usageLevel", () => {
    expect(usageLevel(0.79)).toBe("ok");
    expect(usageLevel(0.8)).toBe("warn");
    expect(usageLevel(1)).toBe("warn");
    expect(usageLevel(1.01)).toBe("over");
  });
  test("project form validates `planned`", () => {
    const base = { name: "X", client: "", tags: "" };
    expect(projectForm.safeParse({ ...base, planned: "12.5" }).success).toBe(true);
    expect(projectForm.safeParse({ ...base, planned: "" }).success).toBe(true);
    const r = projectForm.safeParse({ ...base, planned: "lots" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["planned"]);
  });
});
