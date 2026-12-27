import { type ApiEnvelope, ApiError } from "./api-error";

type Options = {
  fetch?: typeof fetch;
  /** Extra headers on every call, e.g. a bearer token. */
  headers?: () => Record<string, string>;
  /** `fetch` credentials; "include" sends the session cookie to another origin. */
  credentials?: "omit" | "same-origin" | "include";
};

/**
 * A TrackApi over HTTP: `api.entries.add(input)` becomes `POST <base>/api/rpc/entries.add` with the input as JSON.
 * `T` is the type of the API (the `TrackApi` type of the api package, imported as a type only): only its names are used at run
 * time, through a proxy, so this file needs nothing from the server side. A failure throws `ApiError`.
 */
export function createRpcClient<T>(baseUrl: string, options: Options = {}): T {
  const call = async (method: string, input: unknown) => {
    const response = await (options.fetch ?? fetch)(`${baseUrl.replace(/\/$/, "")}/api/rpc/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...options.headers?.() },
      body: JSON.stringify(input ?? null),
      credentials: options.credentials,
    });
    let envelope: ApiEnvelope | undefined;
    try {
      envelope = (await response.json()) as ApiEnvelope;
    } catch {
      throw new ApiError({ message: `The server answered ${response.status}.` }, response.status);
    }
    return unwrapEnvelope(envelope, response.status);
  };
  return createNestedApi<T>(call);
}

/**
 * The flat method names ("entries.add") as nested calls, `api.entries.add(input)`, each going to `call(name, input)`.
 * Shared by every transport that has no list of methods at hand (HTTP, Electron's IPC).
 */
export function createNestedApi<T>(call: (method: string, input: unknown) => Promise<unknown>): T {
  const nest = (path: string[]): unknown =>
    new Proxy(() => {}, {
      get: (_t, key) => (typeof key === "string" && key !== "then" ? nest([...path, key]) : undefined),
      apply: (_t, _this, args) => call(path.join("."), args[0]),
    });
  return nest([]) as T;
}

/** An envelope (what a transport carries) as the data, or a thrown `ApiError`. */
export function unwrapEnvelope<T>(envelope: ApiEnvelope<T>, status?: number): T {
  if (envelope.ok) return envelope.data;
  throw new ApiError(envelope, status);
}
