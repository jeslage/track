import { hostname } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { DeviceHost } from "@track/api/commands/device";
import type { Ctx } from "@track/api/context";
import { invoke, isMethod, isWrite } from "@track/api/invoke";
import { getMeta, LOCAL_ACTOR, localZone } from "@track/core";
import { getDataVersion, getDb } from "@track/db";
import { useNodeSqlite } from "@track/db/node";
import { isLocale } from "@track/shared/locales";
import { LOCALE_META_KEY } from "@track/shared/preferences";
import { app, BrowserWindow, globalShortcut, ipcMain, nativeImage, net, protocol, session, shell } from "electron";
import { CHANGED, INVOKE } from "./ipc";
import { hasMenubar, startMenubar } from "./menubar";
import { startNative } from "./native";
import { startSyncLoop } from "./sync-loop";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = join(here, "renderer");
// The UI is served from its own scheme: module scripts don't load from file:// pages.
const PAGE = "app://ui/index.html";
/**
 * What the page may load: its own files only. Styles may be inline (charts and the component library set style
 * attributes), scripts may not; nothing can be framed, submitted to or fetched from anywhere else. The app talks to the
 * database through the preload bridge, never the network.
 */
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");
const withCsp = (r: Response) => {
  const headers = new Headers(r.headers);
  headers.set("content-security-policy", CSP);
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers });
};
protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

// The person's own database: no server involved, so everything acts as the local user.
useNodeSqlite();
getDb();
/** The language chosen in Settings, else the system's (`TRACK_LOCALE` overrides, for tests). */
const locale = () => {
  const stored = getMeta(LOCALE_META_KEY);
  return process.env.TRACK_LOCALE || (stored && isLocale(stored) ? stored : app.getLocale().split("-")[0]);
};
/** What the API may ask of this computer: open the server's login page in the browser, and a name for the login. */
const device: DeviceHost = {
  openUrl(url) {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
  },
  userAgent: `track-desktop/${app.getVersion()} (${hostname()})`,
};
const ctx = (): Ctx => ({
  actor: LOCAL_ACTOR,
  zone: localZone(),
  locale: locale(),
  device,
});

// With the menu bar app (macOS, packaged) this process is only the dashboard: see menubar.ts.
const companion = hasMenubar();
const windows = new Set<BrowserWindow>();
let nativeRefresh = () => {};
const tellWindows = () => {
  for (const w of windows) w.webContents.send(CHANGED);
  nativeRefresh();
};

// Only our own page may call the API: a navigated or embedded frame is refused.
ipcMain.handle(INVOKE, async (event, name: unknown, input: unknown) => {
  // The route lives in the hash (#/entries), which is not part of which page this is.
  const sender = event.senderFrame?.url.split("#")[0];
  if (sender !== PAGE.replace("/index.html", "/") && sender !== PAGE)
    return { ok: false, message: "Not allowed from this page." };
  if (typeof name !== "string" || !isMethod(name)) return { ok: false, message: "No such method." };
  const envelope = await invoke(name, input, ctx());
  // This process's own writes don't change `data_version` for its own connection, so tell the windows directly.
  if (envelope.ok && isWrite(name)) {
    tellWindows();
    if (!name.startsWith("sync.")) syncSoon();
  }
  return envelope;
});

// Syncing with the server (when logged in) runs in the background; what it brings in is shown like any other change.
const syncSoon = startSyncLoop(tellWindows);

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
    // No native title bar: the page draws its own (see styles.css). macOS keeps its traffic lights, inset into the
    // sidebar; Windows and Linux keep their window buttons as a transparent overlay at the top right.
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "hidden",
    ...(process.platform === "darwin"
      ? { trafficLightPosition: { x: 18, y: 20 } }
      : { titleBarOverlay: { color: "#00000000", symbolColor: "#888888", height: 56 } }),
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
  // TRACK_SMOKE_HASH opens a route (e.g. "/entries") for the self-check.
  void win.loadURL(process.env.TRACK_SMOKE_HASH ? `${PAGE}#${process.env.TRACK_SMOKE_HASH}` : PAGE);
  return win;
}

// The menu bar app opens the dashboard again and again: one window, brought forward.
if (companion) {
  if (!app.requestSingleInstanceLock()) app.quit();
  app.on("second-instance", () => {
    const w = [...windows][0] ?? openWindow();
    if (w.isMinimized()) w.restore();
    w.show();
    w.focus();
  });
}

app.whenReady().then(async () => {
  // Run from source there is no bundle icon: give the Dock the app's own.
  if (process.platform === "darwin" && !app.isPackaged)
    app.dock?.setIcon(nativeImage.createFromPath(join(here, "..", "assets", "icon.png")));
  // app://ui/<path> is a file under dist/renderer; anything outside it, or unknown, is the app's index (client routing).
  // The page asks for nothing from the system (camera, location, notifications, ...).
  session.defaultSession.setPermissionRequestHandler((_w, _p, done) => done(false));
  protocol.handle("app", (request) => {
    const path = decodeURIComponent(new URL(request.url).pathname).replace(/^\/+/, "") || "index.html";
    const file = join(root, path);
    if (!file.startsWith(root)) return withCsp(new Response("Not found", { status: 404 }));
    return net
      .fetch(pathToFileURL(file).href)
      .then((r) => (r.ok ? r : net.fetch(pathToFileURL(join(root, "index.html")).href)))
      .then(withCsp);
  });
  const win = openWindow();
  let native: ReturnType<typeof startNative> | undefined;
  if (companion && !process.env.TRACK_SMOKE) startMenubar();
  if (!companion && (!process.env.TRACK_SMOKE || process.env.TRACK_SMOKE_NATIVE)) {
    // The tray, the shortcut and the notices only matter in the real app (a check may ask for them).
    native = startNative({
      ctx,
      assets: join(here, "..", "assets"),
      changed: tellWindows,
      show: () => {
        const w = [...windows][0] ?? openWindow();
        if (w.isMinimized()) w.restore();
        w.show();
        w.focus();
      },
    });
    nativeRefresh = native.refresh;
  }
  if (process.env.TRACK_SMOKE) {
    // What the page logs (errors above all) shows up in the check's output.
    win.webContents.on("console-message", (e) => {
      if (e.level === "error" || e.level === "warning") console.log(`page ${e.level}: ${e.message}`);
    });
    // A check that needs no screen access: wait until the page shows its title, print what it shows (and save a
    // picture when asked), quit.
    await new Promise<void>((resolve) => win.webContents.once("did-finish-load", () => resolve()));
    let text = "";
    const wanted = process.env.TRACK_SMOKE_WAIT ?? "Dashboard";
    for (let i = 0; i < 60 && !text.includes(wanted); i++) {
      text = await win.webContents.executeJavaScript("document.body.innerText");
      if (!text.includes(wanted)) await new Promise((r) => setTimeout(r, 250));
    }
    // TRACK_SMOKE_JS drives the page (clicks, typing); TRACK_SMOKE_THEN is what must show up afterwards.
    if (process.env.TRACK_SMOKE_JS) {
      await win.webContents.executeJavaScript(process.env.TRACK_SMOKE_JS);
      const then = process.env.TRACK_SMOKE_THEN ?? "";
      for (let i = 0; i < 60 && !text.includes(then); i++) {
        await new Promise((r) => setTimeout(r, 250));
        text = await win.webContents.executeJavaScript("document.body.innerText");
      }
    }
    await new Promise((r) => setTimeout(r, 800)); // charts animate in
    text = await win.webContents.executeJavaScript("document.body.innerText"); // what the data added meanwhile
    if (process.env.TRACK_SMOKE_SHOT) {
      const image = await win.webContents.capturePage();
      (await import("node:fs")).writeFileSync(process.env.TRACK_SMOKE_SHOT, image.toPNG());
    }
    if (native) console.log(`native ${JSON.stringify({ title: native.title() })}`);
    console.log(`smoke ${JSON.stringify({ text })}`);
    app.quit();
  }
});
app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("window-all-closed", () => {
  // The dashboard of the combined app goes away with its window (the menu bar app stays); elsewhere the tray keeps it.
  if (process.platform !== "darwin" || companion) app.quit();
});
app.on("activate", () => {
  if (windows.size === 0) openWindow();
});
