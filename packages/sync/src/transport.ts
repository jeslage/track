import {
  type ApiErrorCode,
  apiError,
  type CatalogRequest,
  type CatalogResponse,
  catalogResponse,
  type EntryRow,
  type MeResponse,
  meResponse,
  PROTOCOL_HEADER,
  PROTOCOL_VERSION,
  type PullResponse,
  type PushResponse,
  pullResponse,
  pushResponse,
} from "./protocol";

/** How a client talks to a sync server. HTTP in the CLI, a fake in tests. */
export interface Transport {
  me(): Promise<MeResponse>;
  pull(since: number, limit?: number): Promise<PullResponse>;
  push(entries: EntryRow[]): Promise<PushResponse>;
  catalog(rows: Pick<CatalogRequest, "clients" | "projects">): Promise<CatalogResponse>;
}

/** A failed call. `code` is the server's, or `network`, `timeout` or `invalid_response` for what never got a proper answer. */
export class TransportError extends Error {
  constructor(
    message: string,
    readonly code: ApiErrorCode | "network" | "timeout" | "invalid_response",
    readonly status = 0,
  ) {
    super(message);
    this.name = "TransportError";
  }
}

type Schema<T> = { safeParse(value: unknown): { success: true; data: T } | { success: false } };

export function createHttpTransport(options: {
  url: string;
  token: string;
  /** Injected in tests. */
  fetch?: typeof fetch;
  timeoutMs?: number;
}): Transport {
  const base = options.url.replace(/\/+$/, "");
  const doFetch = options.fetch ?? fetch;

  async function call<T>(
    path: string,
    schema: Schema<T>,
    init: { method: "GET" | "POST"; body?: unknown } = { method: "GET" },
  ) {
    let response: Response;
    try {
      response = await doFetch(`${base}${path}`, {
        method: init.method,
        headers: {
          authorization: `Bearer ${options.token}`,
          [PROTOCOL_HEADER]: String(PROTOCOL_VERSION),
          ...(init.body === undefined ? {} : { "content-type": "application/json" }),
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
      });
    } catch (e) {
      if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError"))
        throw new TransportError(`${base} did not answer in time.`, "timeout");
      throw new TransportError(`Can't reach ${base}.`, "network");
    }

    const text = await response.text();
    let json: unknown;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {}

    if (!response.ok) {
      const parsed = apiError.safeParse(json);
      if (parsed.success)
        throw new TransportError(parsed.data.error, parsed.data.code ?? "server_error", response.status);
      throw new TransportError(
        `${base} answered ${response.status}. Is that a track server?`,
        "invalid_response",
        response.status,
      );
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success)
      throw new TransportError(
        `${base} sent an answer track doesn't understand. Is that a track server?`,
        "invalid_response",
        response.status,
      );
    return parsed.data;
  }

  return {
    me: () => call("/api/v1/me", meResponse),
    pull: (since, limit) => call(`/api/v1/sync/pull?since=${since}${limit ? `&limit=${limit}` : ""}`, pullResponse),
    push: (entries) =>
      call("/api/v1/sync/push", pushResponse, { method: "POST", body: { protocol: PROTOCOL_VERSION, entries } }),
    catalog: (rows) =>
      call("/api/v1/sync/catalog", catalogResponse, { method: "POST", body: { protocol: PROTOCOL_VERSION, ...rows } }),
  };
}
