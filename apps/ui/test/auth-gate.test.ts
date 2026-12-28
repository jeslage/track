import { expect, test } from "bun:test";
import { ApiError } from "@track/shared/api-error";

// The gate only acts on the web: pretend there is no desktop bridge before loading it.
const { handleAuthError } = await import("../src/lib/auth-gate");

const at = (pathname: string, search = "") => ({ pathname, search }) as Location;
const run = (error: unknown, here: Location) => {
  const went: string[] = [];
  const handled = handleAuthError(error, here, (url) => went.push(url));
  return { handled, went };
};

test("a 401 sends the person to sign in and back to where they were", () => {
  const { handled, went } = run(new ApiError({ message: "Sign in first." }, 401), at("/entries", "?from=2026-12-01"));
  expect(handled).toBe(true);
  expect(went).toEqual(["/login?next=%2Fentries%3Ffrom%3D2026-12-01"]);
});

test("the device page needs a login: signed out, it goes to sign in and back", () => {
  expect(run(new ApiError({ message: "x" }, 401), at("/device")).went).toEqual(["/login?next=%2Fdevice"]);
});

test("other failures, other statuses and the open pages are left alone", () => {
  expect(run(new ApiError({ message: "x" }, 500), at("/")).went).toEqual([]);
  expect(run(new Error("boom"), at("/")).went).toEqual([]);
  for (const page of ["/login", "/forgot-password", "/reset-password", "/invite/abc"])
    expect(run(new ApiError({ message: "x" }, 401), at(page)).went).toEqual([]);
});
