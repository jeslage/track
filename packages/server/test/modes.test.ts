import { expect, test } from "bun:test";
import { serverModeFromEnv } from "../src/config";

const SECRET = "0123456789abcdef0123456789abcdef"; // 32 characters
const TOKEN = "0123456789abcdef";

test("nothing set is a plain local install", () => {
  expect(serverModeFromEnv({})).toEqual({ mode: "local" });
});

test("a token alone is the shared-secret mode", () => {
  expect(serverModeFromEnv({ TRACK_SERVER_TOKEN: TOKEN, TRACK_SERVER_USER: "me" })).toEqual({
    mode: "token",
    config: { token: TOKEN, userId: "me", orgId: null },
  });
});

test("a secret and an address turn on accounts, and the old user name is what the owner adopts", () => {
  expect(serverModeFromEnv({ BETTER_AUTH_SECRET: SECRET, BETTER_AUTH_URL: "https://track.example.com/" })).toEqual({
    mode: "auth",
    config: { secret: SECRET, baseUrl: "https://track.example.com", ipHeader: undefined, trustedOrigins: undefined },
    formerUsers: [null, "owner"],
  });
  const full = serverModeFromEnv({
    BETTER_AUTH_SECRET: SECRET,
    BETTER_AUTH_URL: "http://localhost:3001",
    TRACK_TRUSTED_IP_HEADER: "x-forwarded-for",
    TRACK_TRUSTED_ORIGINS: "https://a.example.com, https://b.example.com",
    TRACK_SERVER_USER: "old-user",
  });
  expect(full).toMatchObject({
    mode: "auth",
    config: { ipHeader: "x-forwarded-for", trustedOrigins: ["https://a.example.com", "https://b.example.com"] },
    formerUsers: [null, "old-user"],
  });
});

test("a mistake is refused with a message that says what to do", () => {
  expect(() =>
    serverModeFromEnv({ TRACK_SERVER_TOKEN: TOKEN, BETTER_AUTH_SECRET: SECRET, BETTER_AUTH_URL: "http://x.test" }),
  ).toThrow("not both");
  expect(() => serverModeFromEnv({ BETTER_AUTH_SECRET: "short", BETTER_AUTH_URL: "http://x.test" })).toThrow(
    "too short",
  );
  expect(() => serverModeFromEnv({ BETTER_AUTH_SECRET: SECRET })).toThrow("BETTER_AUTH_URL");
  expect(() => serverModeFromEnv({ BETTER_AUTH_SECRET: SECRET, BETTER_AUTH_URL: "not a url" })).toThrow("web address");
  expect(() => serverModeFromEnv({ BETTER_AUTH_SECRET: SECRET, BETTER_AUTH_URL: "ftp://x.test" })).toThrow(
    "web address",
  );
  expect(() => serverModeFromEnv({ TRACK_SERVER_TOKEN: "short" })).toThrow("too short");
});
