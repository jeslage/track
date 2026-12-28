import { describe, expect, test } from "bun:test";
import { cleanDeviceCode } from "../src/device-code";
import { describeUserAgent } from "../src/device-kind";
import { safeNext } from "../src/next-path";
import { type TokenMemo, takeResetToken } from "../src/reset-token";
import { deviceCodeForm, forgotForm, profileForm, resetPasswordForm, setupForm, signInForm } from "../src/schemas";

describe("safeNext", () => {
  test("keeps paths on this site and drops everything else", () => {
    expect(safeNext("/projects?x=1")).toBe("/projects?x=1");
    expect(safeNext("/device?user_code=ABCD1234")).toBe("/device?user_code=ABCD1234");
    for (const bad of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
      "evil",
      "",
      "/a\r\nSet-Cookie: x=1",
      "/\t/evil.com", // a browser drops the tab: this is //evil.com
      "/\n/evil.com",
      "/ /evil.com",
      "/\u0000/x",
      " /x",
      "/x y",
    ])
      expect(safeNext(bad)).toBe("/");
    expect(safeNext(undefined)).toBe("/");
    expect(safeNext(["/entries", "/other"])).toBe("/entries");
  });
});

describe("describeUserAgent", () => {
  test("names the CLI's machine, and browsers by browser and system", () => {
    expect(describeUserAgent("track/0.1.0 (Johannes-MacBook.local)")).toEqual({
      name: "Johannes-MacBook.local (track 0.1.0)",
      kind: "cli",
    });
    expect(
      describeUserAgent(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
      ),
    ).toEqual({ name: "Chrome on macOS", kind: "browser" });
    expect(
      describeUserAgent(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
      ).name,
    ).toBe("Safari on macOS");
    expect(describeUserAgent("Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0").name).toBe(
      "Firefox on Linux",
    );
    expect(
      describeUserAgent(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36 Edg/120.0",
      ).name,
    ).toBe("Edge on Windows");
  });
  test("anything else is shown as is, shortened, and nothing is called unknown", () => {
    expect(describeUserAgent(null)).toEqual({ name: "Unknown device", kind: "unknown" });
    expect(describeUserAgent("curl/8.4.0")).toEqual({ name: "curl/8.4.0", kind: "unknown" });
    expect(describeUserAgent("x".repeat(100)).name).toHaveLength(58);
  });
});

describe("forms", () => {
  test("sign in needs a real email and a password", () => {
    expect(signInForm.safeParse({ email: " owner@example.com ", password: "x" }).success).toBe(true);
    expect(signInForm.safeParse({ email: "owner", password: "x" }).success).toBe(false);
    expect(signInForm.safeParse({ email: "owner@example.com", password: "" }).success).toBe(false);
  });
  test("the first sign-up also needs a name and a password of at least 8 characters", () => {
    const ok = { name: "Owner", email: "owner@example.com", password: "long enough" };
    expect(setupForm.safeParse(ok).success).toBe(true);
    expect(setupForm.safeParse({ ...ok, password: "short" }).success).toBe(false);
    expect(setupForm.safeParse({ ...ok, name: " " }).success).toBe(false);
  });
  test("a device code is cleaned up: case, spaces and dashes don't matter", () => {
    expect(deviceCodeForm.parse({ code: " abcd-1234 " }).code).toBe("ABCD1234");
    expect(deviceCodeForm.safeParse({ code: "" }).success).toBe(false);
    expect(deviceCodeForm.safeParse({ code: "no!" }).success).toBe(false);
  });
});

describe("cleanDeviceCode", () => {
  test("case, spaces and dashes don't matter, so a pasted code works", () => {
    expect(cleanDeviceCode("abcd-1234")).toBe("ABCD1234");
    expect(cleanDeviceCode(" ABCD 1234 ")).toBe("ABCD1234");
    expect(cleanDeviceCode("ab\ncd1234")).toBe("ABCD1234");
    expect(cleanDeviceCode("!?")).toBe("");
  });
});

describe("forgot and reset password forms", () => {
  test("the email is trimmed and lower-cased, and has to look like one", () => {
    expect(forgotForm.parse({ email: "  Ann@Example.COM " }).email).toBe("ann@example.com");
    expect(forgotForm.safeParse({ email: "nope" }).success).toBe(false);
  });

  test("a new password needs 8 to 128 characters, typed twice the same", () => {
    expect(resetPasswordForm.safeParse({ password: "long enough", confirm: "long enough" }).success).toBe(true);
    const short = resetPasswordForm.safeParse({ password: "short", confirm: "short" });
    expect(short.success).toBe(false);
    const differ = resetPasswordForm.safeParse({ password: "long enough", confirm: "long enough!" });
    expect(differ.success).toBe(false);
    expect(differ.error?.issues[0]?.path).toEqual(["confirm"]);
    expect(resetPasswordForm.safeParse({ password: "x".repeat(129), confirm: "x".repeat(129) }).success).toBe(false);
  });
});

describe("profileForm", () => {
  test("a name is trimmed and has 1 to 100 characters", () => {
    expect(profileForm.parse({ name: "  Ann Example " }).name).toBe("Ann Example");
    expect(profileForm.safeParse({ name: "   " }).success).toBe(false);
    expect(profileForm.safeParse({ name: "x".repeat(101) }).success).toBe(false);
    expect(profileForm.safeParse({ name: "x".repeat(100) }).success).toBe(true);
    expect(profileForm.safeParse({ name: "\u200b" }).success).toBe(false); // a name that shows as nothing
    expect(profileForm.safeParse({ name: "a\nb" }).success).toBe(false);
    expect(profileForm.safeParse({ name: "山田 太郎" }).success).toBe(true);
  });
});

describe("takeResetToken", () => {
  const fresh = (): TokenMemo => ({ done: false, token: null });

  test("reads the token from the address", () => {
    expect(takeResetToken("?token=abc123", fresh())).toBe("abc123");
  });

  test("a second read, after the page removed the token from the address bar, still has it (React runs effects twice in development)", () => {
    const memo = fresh();
    expect(takeResetToken("?token=abc123", memo)).toBe("abc123");
    expect(takeResetToken("", memo)).toBe("abc123");
    expect(takeResetToken("", memo)).toBe("abc123");
  });

  test("no token, or an error from the server, means a link that doesn't work, and stays so", () => {
    expect(takeResetToken("", fresh())).toBeNull();
    expect(takeResetToken("?error=INVALID_TOKEN", fresh())).toBeNull();
    expect(takeResetToken("?token=abc&error=INVALID_TOKEN", fresh())).toBeNull();
    const memo = fresh();
    takeResetToken("?error=INVALID_TOKEN", memo);
    expect(takeResetToken("?token=late", memo)).toBeNull();
  });
});
