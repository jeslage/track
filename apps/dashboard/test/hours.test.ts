import { describe, expect, test } from "bun:test";
import { parseHours } from "@track/core";
import { hoursInput, PLANNED_PATTERN, plannedHint, plannedMinutes, usageLevel } from "../lib/hours";
import { projectForm } from "../lib/schemas";

describe("planned hours", () => {
  test("pattern accepts hours, decimals, clock form and empty", () => {
    for (const ok of ["", "40", "7.5", "7,5", "7:30", "40d", "5 days", "1,5d", "2d 4h", "2d 7:30"])
      expect(PLANNED_PATTERN.test(ok)).toBe(true);
    for (const bad of ["abc", "-2", "7:75", "1h30", "d", "2d x"]) expect(PLANNED_PATTERN.test(bad)).toBe(false);
  });
  test("hoursInput", () => {
    expect(hoursInput(450)).toBe("7:30");
    expect(hoursInput(6)).toBe("0:06");
    expect(hoursInput(2400)).toBe("40");
    expect(hoursInput(null)).toBe("");
    expect(hoursInput(40 * 480)).toBe("320");
    expect(hoursInput(480)).toBe("8");
  });
  test("plannedHint", () => {
    expect(plannedHint("40d", 8)).toBe("40 days × 8h = 320h in total");
    expect(plannedHint("1d", 8)).toBe("1 day × 8h = 8h in total");
    expect(plannedHint("1,5 days", 7.5)).toBe("1.5 days × 7.5h = 11h 15m in total");
    expect(plannedHint("2d 4h", 8)).toBe("2 days × 8h + 4h = 20h in total");
    expect(plannedHint("7:30", 8)).toBe("7h 30m in total");
    expect(plannedHint("40", 8)).toBe("40h in total");
    expect(plannedHint("", 8)).toBeNull();
    expect(plannedHint("abc", 8)).toBeNull();
  });
  test("plannedMinutes mirrors core's parseHours", () => {
    for (const input of ["40", "7.5", "7:30", "7h30", "40d", "5 days", "2d 4h", "2d 7:30", "2d 3d", "abc"])
      expect(plannedMinutes(input, 8)).toBe(parseHours(input, 8));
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
    expect(projectForm.safeParse({ ...base, planned: "40d" }).success).toBe(true);
    expect(projectForm.safeParse({ ...base, planned: "" }).success).toBe(true);
    const r = projectForm.safeParse({ ...base, planned: "lots" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["planned"]);
  });
});
