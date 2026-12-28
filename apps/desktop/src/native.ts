import { join } from "node:path";
import type { Ctx } from "@track/api/context";
import { invoke } from "@track/api/invoke";
import type { RunningTimer } from "@track/api/queries";
import { formatDuration, toZonedInput } from "@track/core/pure";
import { ForgottenReminder, IdleMonitor, idleThreshold } from "@track/shared/idle-monitor";
import { app, dialog, globalShortcut, Menu, Notification, nativeImage, powerMonitor, Tray } from "electron";
import { text } from "./texts";

type Options = {
  ctx: () => Ctx;
  /** Shows the app's window (and opens one if there is none). */
  show: () => void;
  /** Tells the windows that data changed. */
  changed: () => void;
  assets: string;
};

type Recent = { key: string; name: string; client: string | null };

/**
 * What the app does outside its window: a tray icon with the running timer and a few quick actions, a global shortcut
 * that brings the window up, a notice for a forgotten timer, and the question after a long break with a timer running.
 */
export function startNative({ ctx, show, changed, assets }: Options) {
  const call = async <T>(name: Parameters<typeof invoke>[0], input?: unknown) => {
    const r = await invoke(name, input, ctx());
    return r.ok ? (r.data as T) : null;
  };
  const words = (key: Parameters<typeof text>[1], values?: Record<string, string>) =>
    text(ctx().locale ?? "en", key, values);

  const mac = process.platform === "darwin";
  const icon = nativeImage.createFromPath(join(assets, mac ? "trayTemplate.png" : "tray.png"));
  if (mac) icon.setTemplateImage(true);
  const tray = new Tray(icon);
  tray.setToolTip("Track");
  tray.on("click", () => (mac ? undefined : show()));

  let running: RunningTimer | null = null;
  const label = (r: Pick<RunningTimer, "key" | "project">) => `${r.key} ${r.project}`;

  async function refresh() {
    running = (await call<RunningTimer[]>("timers.running"))?.[0] ?? null;
    const recent = (await call<Recent[]>("projects.recent", { limit: 5 })) ?? [];
    const lang = ctx().locale ?? "en";
    const elapsed = running ? formatDuration(running.elapsedMs, lang) : "";
    if (mac) tray.setTitle(running ? elapsed : "");
    tray.setToolTip(running ? `${label(running)} · ${elapsed}` : "Track");
    const startItems = recent
      .filter((p) => p.key !== running?.key)
      .map((p) => ({
        label: `${words(running ? "switchTo" : "recent")} ${p.key} ${p.name}`,
        click: async () => {
          const input = { project: p.key, description: "" };
          await call(running ? "timer.switch" : "timer.start", input);
          changed();
          void refresh();
        },
      }));
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: running ? `${label(running)} · ${elapsed}` : words("idle"), enabled: false },
        ...(running
          ? [
              {
                label: words("stop"),
                click: async () => {
                  if (running) await call("timer.stop", { id: running.id });
                  changed();
                  void refresh();
                },
              },
            ]
          : []),
        ...(startItems.length ? [{ type: "separator" as const }, ...startItems] : []),
        { type: "separator" },
        { label: words("open"), click: show },
        { label: words("quit"), click: () => app.quit() },
      ]),
    );
    notifyIfForgotten();
    await askAfterBreak();
  }

  const reminder = new ForgottenReminder();
  function notifyIfForgotten() {
    if (!running || !reminder.shouldRemind(running) || !Notification.isSupported()) return;
    const n = new Notification({
      title: words("forgottenTitle", { project: label(running) }),
      body: words("forgottenBody", { elapsed: formatDuration(running.elapsedMs, ctx().locale ?? "en") }),
    });
    n.on("click", show);
    n.show();
  }

  // Idle detection: after a break of $TRACK_IDLE_MINUTES (default 10) with a timer running, ask what to do with it.
  const monitor = new IdleMonitor(idleThreshold(process.env.TRACK_IDLE_MINUTES));
  powerMonitor.on("suspend", () => monitor.noteSleep(new Date(), powerMonitor.getSystemIdleTime()));
  let asking = false;
  async function askAfterBreak() {
    if (asking) return;
    const prompt = monitor.observe(
      new Date(),
      powerMonitor.getSystemIdleTime(),
      running ? { startedAt: new Date(running.startedAt), forgotten: running.forgotten } : null,
    );
    if (!prompt || !running) return;
    asking = true;
    try {
      const lang = ctx().locale ?? "en";
      const zone = ctx().zone;
      const since = new Intl.DateTimeFormat(lang, { timeStyle: "short", timeZone: zone }).format(prompt.awaySince);
      const { response } = await dialog.showMessageBox({
        type: "question",
        title: "Track",
        message: words("idleTitle", {
          duration: formatDuration(prompt.returnedAt.getTime() - prompt.awaySince.getTime(), lang),
        }),
        detail: words("idleBody", { project: label(running), since }),
        buttons: [words("keep"), words("stopAt", { since }), words("removeBreak")],
        defaultId: 0,
        cancelId: 0,
      });
      if (response === 0) return;
      const current = running;
      // Both answers stop the timer where the break began; removing the break starts the same project again.
      const at = toZonedInput(zone, prompt.awaySince);
      if ((await call("timer.stop", { id: current.id, at })) === null) return;
      if (response === 2) await call("timer.start", { project: current.key, description: current.description ?? "" });
      changed();
      await refresh();
    } finally {
      asking = false;
    }
  }

  // The window comes up from anywhere. (Not every combination can be taken; a refused one just doesn't work.)
  globalShortcut.register("CommandOrControl+Shift+Space", show);

  void refresh();
  const timer = setInterval(() => void refresh(), 10_000);
  timer.unref();
  return {
    /** Call when data changed (own writes, a sync, the CLI): the tray follows at once. */
    refresh: () => void refresh(),
    /** What the tray shows next to its icon (the running timer; macOS only). */
    title: () => (mac ? tray.getTitle() : ""),
  };
}
