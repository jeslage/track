import { describe, expect, test } from "bun:test";
import { type DeviceCode, type DeviceFlowError, deviceLogin, signOut } from "../src";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
type Call = { url: string; body: Record<string, unknown>; headers: Record<string, string> };

/** A server that answers the code request, then each poll from `polls` in turn. */
function server(
  polls: Response[],
  code: Response = json({
    device_code: "dev123",
    user_code: "ABCD1234",
    verification_uri: "https://t.example/device",
    verification_uri_complete: "https://t.example/device?user_code=ABCD1234",
    expires_in: 600,
    interval: 5,
  }),
) {
  const calls: Call[] = [];
  const sleeps: number[] = [];
  let poll = 0;
  const fetch = (async (url: string, init: RequestInit) => {
    calls.push({
      url,
      body: JSON.parse((init.body as string) ?? "{}"),
      headers: init.headers as Record<string, string>,
    });
    if (url.endsWith("/device/code")) return code;
    return polls[Math.min(poll++, polls.length - 1)].clone(); // a body can be read once
  }) as unknown as typeof globalThis.fetch;
  return { calls, sleeps, fetch, sleep: async (ms: number) => void sleeps.push(ms) };
}

const run = (s: ReturnType<typeof server>, onCode: (c: DeviceCode) => void = () => {}) =>
  deviceLogin({ url: "https://t.example/", userAgent: "track/0.1.0 (laptop)", onCode, fetch: s.fetch, sleep: s.sleep });

describe("deviceLogin", () => {
  test("shows the code, waits while it is pending, and returns the token", async () => {
    const s = server([
      json({ error: "authorization_pending" }, 400),
      json({ error: "authorization_pending" }, 400),
      json({ access_token: "tok-1", token_type: "Bearer" }),
    ]);
    let shown: DeviceCode | undefined;
    expect(await run(s, (c) => (shown = c))).toEqual({ token: "tok-1" });
    expect(shown).toEqual({
      userCode: "ABCD1234",
      verificationUri: "https://t.example/device",
      verificationUriComplete: "https://t.example/device?user_code=ABCD1234",
      expiresInSeconds: 600,
    });
    expect(s.sleeps).toEqual([5000, 5000, 5000]); // the server's interval, before every poll
    expect(s.calls[0].url).toBe("https://t.example/api/auth/device/code"); // no double slash
    expect(s.calls[1].body).toEqual({
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      device_code: "dev123",
      client_id: "track-cli",
    });
  });

  test("every request names this machine", async () => {
    const s = server([json({ access_token: "tok" })]);
    await run(s);
    expect(s.calls.every((c) => c.headers["user-agent"] === "track/0.1.0 (laptop)")).toBe(true);
  });

  test("slow_down makes it wait longer", async () => {
    const s = server([json({ error: "slow_down" }, 400), json({ access_token: "tok" })]);
    await run(s);
    expect(s.sleeps).toEqual([5000, 10000]);
  });

  test("denied, expired and refused logins end with a message that says what happened", async () => {
    const fail = async (poll: Response) => {
      try {
        await run(server([poll]));
      } catch (e) {
        return e as DeviceFlowError;
      }
      throw new Error("should have failed");
    };
    const denied = await fail(json({ error: "access_denied" }, 400));
    expect([denied.code, denied.message]).toEqual(["denied", "The login was denied in the browser."]);
    expect((await fail(json({ error: "expired_token" }, 400))).code).toBe("expired");
    expect((await fail(json({ error: "invalid_grant" }, 400))).code).toBe("failed");
  });

  test("it gives up when the code's lifetime is over", async () => {
    const s = server(
      [json({ error: "authorization_pending" }, 400)],
      json({ device_code: "d", user_code: "U", expires_in: 12, interval: 5 }),
    );
    await expect(run(s)).rejects.toMatchObject({ code: "expired" });
    expect(s.sleeps.length).toBeLessThan(5); // not forever
  });

  test("a server without accounts, one that isn't a track server, and one that can't be reached", async () => {
    await expect(run(server([], json({ error: "Not found" }, 404)))).rejects.toMatchObject({
      code: "not_accounts",
      message: expect.stringContaining("--token"),
    });
    await expect(run(server([], json({ hello: "world" })))).rejects.toMatchObject({ code: "failed" });
    const down = {
      fetch: (async () => Promise.reject(new TypeError("fetch failed"))) as unknown as typeof globalThis.fetch,
      sleep: async () => {},
    };
    await expect(
      deviceLogin({ url: "https://t.example", userAgent: "x", onCode: () => {}, ...down }),
    ).rejects.toMatchObject({ code: "network" });
  });
});

describe("signOut", () => {
  test("ends the login with the token as bearer, and says whether it worked", async () => {
    const seen: Call[] = [];
    const fetch = (async (url: string, init: RequestInit) => {
      seen.push({ url, body: {}, headers: init.headers as Record<string, string> });
      return json({ success: true });
    }) as unknown as typeof globalThis.fetch;
    expect(await signOut({ url: "https://t.example/", token: "tok-1", userAgent: "track/0.1.0 (laptop)", fetch })).toBe(
      true,
    );
    expect(seen[0].url).toBe("https://t.example/api/auth/sign-out");
    expect(seen[0].headers.authorization).toBe("Bearer tok-1");

    const down = (async () => Promise.reject(new TypeError("down"))) as unknown as typeof globalThis.fetch;
    expect(await signOut({ url: "https://t.example", token: "t", userAgent: "x", fetch: down })).toBe(false);
    const notFound = (async () => json({}, 404)) as unknown as typeof globalThis.fetch;
    expect(await signOut({ url: "https://t.example", token: "t", userAgent: "x", fetch: notFound })).toBe(false);
  });
});
