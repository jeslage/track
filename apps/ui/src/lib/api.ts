import type { TrackApi } from "@track/api/methods";
import type { ApiEnvelope } from "@track/shared/api-error";
import { createNestedApi, createRpcClient, unwrapEnvelope } from "@track/shared/rpc-client";

/** What the desktop app's preload script puts on `window` (see apps/desktop/src/preload.ts). */
type Bridge = {
  /** `process.platform` of the desktop app (darwin, win32, linux). */
  platform: string;
  invoke(name: string, input: unknown): Promise<ApiEnvelope>;
  onChange(callback: () => void): () => void;
};
declare global {
  interface Window {
    track?: Bridge;
  }
}

/**
 * The one TrackApi of the app: through the Electron bridge when there is one (the local database, no network), else
 * over HTTP to the server this page came from (or `VITE_TRACK_URL` in development).
 */
export const api: TrackApi = window.track
  ? createNestedApi<TrackApi>(async (name, input) => unwrapEnvelope(await window.track!.invoke(name, input)))
  : createRpcClient<TrackApi>(import.meta.env.VITE_TRACK_URL ?? window.location.origin, { credentials: "include" });

/**
 * Calls `callback` when data changed outside this page: the desktop app tells it over the bridge, the server over
 * Server-Sent Events (which the browser reconnects by itself; a 401, signed out, ends it for good).
 */
export function onExternalChange(callback: () => void): () => void {
  if (window.track) return window.track.onChange(callback);
  if (typeof EventSource === "undefined") return () => {};
  const source = new EventSource(`${import.meta.env.VITE_TRACK_URL ?? ""}/api/events`, { withCredentials: true });
  source.addEventListener("change", callback);
  return () => source.close();
}
