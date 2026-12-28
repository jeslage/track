import { contextBridge, ipcRenderer } from "electron";
import { CHANGED, INVOKE } from "./ipc";

// The only thing the page gets: call a TrackApi method (the answer is the envelope) and hear about changes.
contextBridge.exposeInMainWorld("track", {
  platform: process.platform,
  invoke: (name: string, input: unknown) => ipcRenderer.invoke(INVOKE, name, input),
  onChange: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on(CHANGED, listener);
    return () => ipcRenderer.removeListener(CHANGED, listener);
  },
});
