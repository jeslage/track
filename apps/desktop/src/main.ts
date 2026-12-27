import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Ctx } from "@track/api/context";
import { invoke, isMethod, isWrite } from "@track/api/invoke";
import { LOCAL_ACTOR, localZone } from "@track/core";
import { getDataVersion, getDb } from "@track/db";
import { useNodeSqlite } from "@track/db/node";
import { app, BrowserWindow, ipcMain } from "electron";
import { CHANGED, INVOKE } from "./ipc";

const here = fileURLToPath(new URL(".", import.meta.url));
const page = join(here, "renderer/index.html");

// The person's own database: no server involved, so everything acts as the local user.
useNodeSqlite();
getDb();
const ctx = (): Ctx => ({ actor: LOCAL_ACTOR, zone: localZone(), locale: app.getLocale().split("-")[0] });

const windows = new Set<BrowserWindow>();
const tellWindows = () => {
  for (const w of windows) w.webContents.send(CHANGED);
};

// Only our own page may call the API: a navigated or embedded frame is refused.
ipcMain.handle(INVOKE, async (event, name: unknown, input: unknown) => {
  if (event.senderFrame?.url !== new URL(`file://${page}`).href)
    return { ok: false, message: "Not allowed from this page." };
  if (typeof name !== "string" || !isMethod(name)) return { ok: false, message: "No such method." };
  const envelope = await invoke(name, input, ctx());
  // This process's own writes don't change `data_version` for its own connection, so tell the windows directly.
  if (envelope.ok && isWrite(name)) tellWindows();
  return envelope;
});

// Writes by other processes (the CLI, a sync) do change it.
let version = getDataVersion();
setInterval(() => {
  const next = getDataVersion();
  if (next !== version) {
    version = next;
    tellWindows();
  }
}, 1000).unref();

function openWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    show: !process.env.TRACK_SMOKE,
    webPreferences: {
      preload: join(here, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  windows.add(win);
  win.on("closed", () => windows.delete(win));
  // Nothing else is ever loaded in a window: links open outside, navigation is refused.
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  void win.loadFile(page);
  return win;
}

app.whenReady().then(async () => {
  const win = openWindow();
  if (process.env.TRACK_SMOKE) {
    // A check that needs no screen access: ask the page what it got through the bridge, print it, quit.
    await new Promise<void>((resolve) => win.webContents.once("did-finish-load", () => resolve()));
    const out = await win.webContents.executeJavaScript("window.__smoke");
    console.log(`smoke ${JSON.stringify(out)}`);
    app.quit();
  }
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
app.on("activate", () => {
  if (windows.size === 0) openWindow();
});
