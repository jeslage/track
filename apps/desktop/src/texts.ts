// The few words the main process shows itself (tray menu, notifications, the idle question), in the app's languages.
// Everything inside the window uses the dashboard's messages instead.

const en = {
  open: "Open Track",
  quit: "Quit",
  idle: "No timer running",
  stop: "Stop timer",
  recent: "Start",
  switchTo: "Switch to",
  forgottenTitle: "{project} is still running",
  forgottenBody: "Running for {elapsed}. Open Track to stop it and say when work really ended.",
  idleTitle: "You were away for {duration}",
  idleBody: "{project} kept running while you were away. Since {since}.",
  keep: "Keep the time",
  stopAt: "Stop at {since}",
  removeBreak: "Remove the break",
} as const;

const de: Record<keyof typeof en, string> = {
  open: "Track öffnen",
  quit: "Beenden",
  idle: "Kein Timer läuft",
  stop: "Timer stoppen",
  recent: "Starten",
  switchTo: "Wechseln zu",
  forgottenTitle: "{project} läuft noch",
  forgottenBody:
    "Läuft seit {elapsed}. Öffne Track, um den Timer zu stoppen und anzugeben, wann die Arbeit wirklich endete.",
  idleTitle: "Du warst {duration} weg",
  idleBody: "{project} lief weiter, während du weg warst. Seit {since}.",
  keep: "Zeit behalten",
  stopAt: "Um {since} stoppen",
  removeBreak: "Pause entfernen",
};

export type TextKey = keyof typeof en;

/** The text for `key` in `locale` (English for any other language), with `{name}` filled in. */
export function text(locale: string, key: TextKey, values: Record<string, string> = {}): string {
  const template = (locale.startsWith("de") ? de : en)[key];
  return template.replace(/\{(\w+)\}/g, (_, name: string) => values[name] ?? "");
}
