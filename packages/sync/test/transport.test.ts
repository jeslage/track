import { describe, expect, test } from "bun:test";
import { createHttpTransport, PROTOCOL_HEADER, PROTOCOL_VERSION, protocolError, type TransportError } from "../src";
import { entry } from "./helpers";

type Call = { url: string; init: RequestInit };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function transport(answer: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return answer({ url, init });
  }) as unknown as typeof globalThis.fetch;
  return { calls, t: createHttpTransport({ url: "https://track.example.com/", token: "secret", fetch }) };
}

describe("requests", () => {
  test("every call carries the token and the protocol version", async () => {
    const { t, calls } = transport(() => json({ protocol: 1, userId: "u1", orgId: null, serverId: "s1" }));
    expect((await t.me()).serverId).toBe("s1");
    expect(calls[0].url).toBe("https://track.example.com/api/v1/me"); // no double slash
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer secret");
    expect(headers[PROTOCOL_HEADER]).toBe(String(PROTOCOL_VERSION));
  });

  test("pull puts the cursor and limit in the query", async () => {
    const { t, calls } = transport(() => json({ changes: [], nextSince: 5, hasMore: false }));
    expect(await t.pull(5, 100)).toEqual({ changes: [], nextSince: 5, hasMore: false });
    expect(calls[0].url).toBe("https://track.example.com/api/v1/sync/pull?since=5&limit=100");
  });

  test("push and catalog post JSON with the version in the body", async () => {
    const e = entry({ serverSeq: null });
    const { t, calls } = transport(({ url }) =>
      url.endsWith("push") ? json({ results: [] }) : json({ clients: [], projects: [] }),
    );
    await t.push([e]);
    await t.catalog({ clients: [], projects: [] });
    expect(calls.map((c) => c.init.method)).toEqual(["POST", "POST"]);
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ protocol: PROTOCOL_VERSION, entries: [e] });
    expect(JSON.parse(calls[1].init.body as string)).toEqual({ protocol: PROTOCOL_VERSION, clients: [], projects: [] });
  });
});

describe("failures become TransportErrors with a code", () => {
  const failing = async (answer: Parameters<typeof transport>[0]) => {
    try {
      await transport(answer).t.me();
    } catch (e) {
      return e as TransportError;
    }
    throw new Error("should have failed");
  };

  test("the server's own error, with its code and status", async () => {
    const e = await failing(() => json({ error: "Wrong token.", code: "unauthorized" }, 401));
    expect([e.code, e.status, e.message]).toEqual(["unauthorized", 401, "Wrong token."]);
  });

  test("a version mismatch says who has to update", async () => {
    // (a version-1 server has no older client to tell this to yet; this is the body a newer server sends)
    const body = { error: "This server is newer than your track. Update track.", code: "client_too_old" };
    const e = await failing(() => json(body, 426));
    expect(e.code).toBe("client_too_old");
    expect(e.message).toContain("Update track");
  });

  test("something that isn't a track server", async () => {
    expect((await failing(() => new Response("<html>nginx</html>", { status: 502 }))).code).toBe("invalid_response");
    expect((await failing(() => json({ hello: "world" }))).code).toBe("invalid_response");
  });

  test("an unreachable server and a slow one", async () => {
    expect((await failing(() => Promise.reject(new TypeError("fetch failed")))).code).toBe("network");
    const slow = new DOMException("timed out", "TimeoutError");
    expect((await failing(() => Promise.reject(slow))).code).toBe("timeout");
  });
});

describe("protocolError (the server's side of the handshake)", () => {
  test("the current version passes; missing, junk and other versions don't", () => {
    expect(protocolError(String(PROTOCOL_VERSION))).toBeUndefined();
    expect(protocolError(null)?.status).toBe(400);
    expect(protocolError("abc")?.status).toBe(400);
    expect(protocolError("0")?.status).toBe(400);
    expect(protocolError(String(PROTOCOL_VERSION + 1))).toEqual({
      status: 426,
      body: { error: "Your track is newer than this server. Update the server.", code: "server_too_old" },
    });
  });
});
