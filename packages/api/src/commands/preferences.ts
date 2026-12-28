import { deleteMeta, getMeta, getProject, setMeta, TrackError, ZONE_META_KEY } from "@track/core";
import { DASHBOARD_META_KEY, normalizeLayout } from "@track/shared/dashboard-layout";
import { MAX_PINNED, PINNED_META_KEY, parsePinned, togglePin } from "@track/shared/pinned";
import { LOCALE_META_KEY, THEME_META_KEY } from "@track/shared/preferences";
import type { DashboardLayoutInput, LocaleInput, ThemeInput, TogglePinInput, ZoneInput } from "@track/shared/schemas";
import { DEFAULT_THEME } from "@track/shared/themes";
import type { Ctx } from "../context";

// A person's display settings. Without accounts (the desktop app, the local dashboard) they are the machine's and live in
// the database's `meta` table, the same keys `track config timezone` and the dashboard use. A server with accounts keeps
// them on the user instead: it passes its own `PrefStore` in the context.

/** Where settings are kept: the `meta` table by default. A value of null removes the setting. */
export type PrefStore = { get(key: string): string | null; set(key: string, value: string | null): void };

const metaStore: PrefStore = {
  get: (key) => getMeta(key) ?? null,
  set: (key, value) => (value === null ? deleteMeta(key) : setMeta(key, value)),
};
const storeOf = (ctx: Ctx) => ctx.prefs ?? metaStore;

/** What is stored; an empty zone, theme or language means "automatic" / the default. */
export type Preferences = {
  zone: string;
  theme: string;
  locale: string;
  /** The stored layout (JSON), null for the default dashboard. */
  dashboard: string | null;
  /** Ids of the pinned projects, in order. */
  pinned: string[];
};

export function getPreferences(ctx: Ctx): Preferences {
  const store = storeOf(ctx);
  return {
    zone: store.get(ZONE_META_KEY) ?? "",
    theme: store.get(THEME_META_KEY) ?? DEFAULT_THEME,
    locale: store.get(LOCALE_META_KEY) ?? "",
    dashboard: store.get(DASHBOARD_META_KEY),
    pinned: parsePinned(store.get(PINNED_META_KEY)),
  };
}

export function setZone(input: ZoneInput, ctx: Ctx): { zone: string } {
  storeOf(ctx).set(ZONE_META_KEY, input.zone || null);
  return { zone: input.zone };
}

export function setTheme(input: ThemeInput, ctx: Ctx): { theme: string } {
  storeOf(ctx).set(THEME_META_KEY, input.theme === DEFAULT_THEME ? null : input.theme);
  return { theme: input.theme };
}

export function setLocale(input: LocaleInput, ctx: Ctx): { locale: string } {
  storeOf(ctx).set(LOCALE_META_KEY, input.locale || null);
  return { locale: input.locale };
}

/** The layout is normalized again here, so a stored one never holds an unknown widget or a row too wide for it. */
export function saveDashboard(input: DashboardLayoutInput, ctx: Ctx): void {
  storeOf(ctx).set(DASHBOARD_META_KEY, JSON.stringify(normalizeLayout(input)));
}

export function resetDashboard(ctx: Ctx): void {
  storeOf(ctx).set(DASHBOARD_META_KEY, null);
}

/** Pins a project to the dashboard, or unpins it. Pinning needs a project this person can see; unpinning always works. */
export function toggleProjectPin(input: TogglePinInput, ctx: Ctx): { pinned: boolean } {
  const store = storeOf(ctx);
  const current = parsePinned(store.get(PINNED_META_KEY));
  const pinning = !current.includes(input.projectId);
  if (pinning) {
    if (!getProject(input.projectId, ctx.actor))
      throw new TrackError("That project doesn't exist.", { code: "pin.noProject" });
    if (current.length >= MAX_PINNED)
      throw new TrackError(`You can pin up to ${MAX_PINNED} projects.`, {
        code: "pin.tooMany",
        params: { max: MAX_PINNED },
      });
  }
  store.set(PINNED_META_KEY, JSON.stringify(togglePin(current, input.projectId)));
  return { pinned: pinning };
}
