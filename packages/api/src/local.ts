import type { Ctx } from "./context";
import { invoke, isMethod, unwrap } from "./invoke";
import type { TrackApi } from "./methods";

/**
 * TrackApi in this process, straight on the local database: the desktop app's transport. `ctx` is read on every call, so
 * a changed zone or language applies at once. Failures reject with `ApiError`, like over HTTP.
 */
export function createLocalApi(ctx: Ctx | (() => Ctx)): TrackApi {
  const nest = (path: string[]): unknown =>
    new Proxy(() => {}, {
      get: (_t, key) => (typeof key === "string" && key !== "then" ? nest([...path, key]) : undefined),
      apply: async (_t, _this, args) => {
        const name = path.join(".");
        if (!isMethod(name)) throw new TypeError(`Unknown TrackApi method ${name}`);
        return unwrap(await invoke(name, args[0], typeof ctx === "function" ? ctx() : ctx));
      },
    });
  return nest([]) as TrackApi;
}
