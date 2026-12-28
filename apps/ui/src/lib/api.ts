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

/** Calls `callback` when data changed outside this page (the desktop app tells it; on the web it never fires yet). */
export const onExternalChange = (callback: () => void): (() => void) => window.track?.onChange(callback) ?? (() => {});
