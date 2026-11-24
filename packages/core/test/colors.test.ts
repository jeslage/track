import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");

test("client colors: palette, validation, suggestion", async () => {
  const { addClient, updateClient, validateClientColor, suggestClientColor } = await import("../src/clients");
  const { CLIENT_COLORS, clientColorHex, isClientColor } = await import("../src/colors");

  expect(clientColorHex("blue")).toBe("#3b82f6");
  expect(clientColorHex("nope")).toBeUndefined();
  expect(clientColorHex(null)).toBeUndefined();
  expect(isClientColor("red")).toBe(true);
  expect(validateClientColor("red")).toBeUndefined();
  expect(validateClientColor("nope")).toContain("Unknown color");

  // without an explicit color the next unused palette color is assigned
  const a = addClient("Alpha");
  const b = addClient("Beta");
  expect([a.color, b.color]).toEqual([CLIENT_COLORS[0].name, CLIENT_COLORS[1].name]);
  expect(suggestClientColor()).toBe(CLIENT_COLORS[2].name);

  const c = addClient("Gamma", undefined, "Blue");
  expect(c.color).toBe("blue");
  expect(updateClient(c.id, { color: "pink" }).color).toBe("pink");
});
