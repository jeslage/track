import { afterEach, expect, test } from "bun:test";
import { resetPasswordSender } from "../src";

const saved = { url: process.env.TRACK_SMTP_URL, from: process.env.TRACK_MAIL_FROM };
afterEach(() => {
  for (const [key, value] of [
    ["TRACK_SMTP_URL", saved.url],
    ["TRACK_MAIL_FROM", saved.from],
  ] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

test("forgot password is on only where the server can send mail", () => {
  delete process.env.TRACK_SMTP_URL;
  delete process.env.TRACK_MAIL_FROM;
  expect(resetPasswordSender()).toBeUndefined();
  process.env.TRACK_SMTP_URL = "smtp://localhost:1125";
  process.env.TRACK_MAIL_FROM = "track@example.com";
  expect(typeof resetPasswordSender()).toBe("function");
  // Half a configuration is a mistake to hear about, not a reason to turn mail off quietly.
  delete process.env.TRACK_MAIL_FROM;
  expect(() => resetPasswordSender()).toThrow();
});
