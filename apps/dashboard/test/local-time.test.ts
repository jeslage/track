import { expect, test } from "bun:test";
import { toLocalInput } from "@/lib/local-time";

// `bun run test` sets TZ=Europe/Berlin.
test("formats an instant in local time without seconds", () => {
  expect(toLocalInput("2026-11-24T08:30:45.000Z")).toBe("2026-11-24T09:30"); // CET, UTC+1
  expect(toLocalInput("2026-07-01T08:30:00.000Z")).toBe("2026-07-01T10:30"); // CEST, UTC+2
});

test("round-trips through new Date()", () => {
  const local = toLocalInput("2026-03-29T00:30:00.000Z"); // day of the DST change
  expect(toLocalInput(new Date(local))).toBe(local);
});
