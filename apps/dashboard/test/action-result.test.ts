import { expect, test } from "bun:test";
import { TrackError } from "@track/core";
import { z } from "zod";
import { toResult } from "@/lib/action-result";

const schema = z.object({ name: z.string().trim().min(1, "Enter a name"), code: z.string().min(2, "Too short") });

test("valid input runs fn with the parsed value", async () => {
  const r = await toResult(schema, { name: "  Acme ", code: "AC" }, (v) => v.name);
  expect(r).toEqual({ ok: true, data: "Acme" });
});

test("invalid input gives one message per field and never runs fn", async () => {
  let ran = false;
  const r = await toResult(schema, { name: " ", code: "A" }, () => {
    ran = true;
  });
  expect(ran).toBe(false);
  expect(r).toEqual({
    ok: false,
    error: "Enter a name",
    fieldErrors: { name: "Enter a name", code: "Too short" },
  });
});

test("a TrackError becomes a result, other errors are thrown", async () => {
  const rule = await toResult(schema, { name: "a", code: "ab" }, () => {
    throw new TrackError("Already tracking X.");
  });
  expect(rule).toEqual({ ok: false, error: "Already tracking X." });
  await expect(
    toResult(schema, { name: "a", code: "ab" }, () => {
      throw new Error("boom");
    }),
  ).rejects.toThrow("boom");
});
