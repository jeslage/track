"use server";

import { setOrganizationZone, setUserDashboard, setUserLocale, setUserTheme, setUserZone } from "@track/auth";
import { deleteMeta, setMeta, TrackError, ZONE_META_KEY } from "@track/core";
import { cookies } from "next/headers";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/lib/actions/run";
import { DASHBOARD_META_KEY, normalizeLayout } from "@/lib/dashboard-layout";
import { LOCALE_COOKIE, LOCALE_META_KEY } from "@/lib/locale-cookie";
import { LOCALES } from "@/lib/locales";
import {
  type DashboardLayoutInput,
  dashboardLayoutInput,
  type LocaleInput,
  localeInput,
  type ThemeInput,
  themeInput,
  type ZoneInput,
  zoneInput,
} from "@/lib/schemas";
import { THEME_COOKIE, THEME_META_KEY } from "@/lib/theme-cookie";
import { DEFAULT_THEME, themeById } from "@/lib/themes";

type Done = { message: string };

/**
 * The zone this person's times are shown and typed in. With accounts it is theirs (empty = follow the browser); on a
 * machine without accounts it is the one setting of that machine (empty = the device's own), the same one
 * `track config timezone` writes.
 */
export async function setDisplayZoneAction(input: ZoneInput): Promise<ActionResult<Done>> {
  return runAction(zoneInput, input, (v, actor, _zone, t) => {
    // An account (it has a user id) keeps its own zone; the local user of a machine without accounts keeps the machine's.
    if (actor.userId) setUserZone(actor.userId, v.zone || null);
    else if (v.zone) setMeta(ZONE_META_KEY, v.zone);
    else deleteMeta(ZONE_META_KEY);
    return { message: v.zone ? t("preferences.zoneSet", { zone: v.zone }) : t("preferences.zoneAuto") };
  });
}

/** The zone team reports and exports cut days and months in. Needs `org:update` (core checks it). */
export async function setOrganizationZoneAction(input: ZoneInput): Promise<ActionResult<Done>> {
  return runAction(zoneInput, input, (v, actor, _zone, t) => {
    if (!actor.userId) throw new TrackError(t("preferences.orgNoAccounts"));
    if (!v.zone) throw new TrackError(t("preferences.orgChoose"));
    setOrganizationZone(v.zone, actor);
    return { message: t("preferences.orgZoneSet", { zone: v.zone }) };
  });
}

/**
 * The color theme this person sees. With accounts it is theirs; without, the machine's (`meta`). The cookie keeps
 * pages with no signed-in account (and a browser the account hasn't chosen in yet) in step.
 */
export async function setThemeAction(input: ThemeInput): Promise<ActionResult<Done>> {
  const result = await runAction(themeInput, input, (v, actor, _zone, t) => {
    if (actor.userId) setUserTheme(actor.userId, v.theme === DEFAULT_THEME ? null : v.theme);
    else if (v.theme === DEFAULT_THEME) deleteMeta(THEME_META_KEY);
    else setMeta(THEME_META_KEY, v.theme);
    return { message: t("preferences.theme", { name: themeById(v.theme).name }) };
  });
  if (result.ok) {
    (await cookies()).set(THEME_COOKIE, input.theme, { path: "/", maxAge: 31536000, sameSite: "lax" });
  }
  return result;
}

/**
 * The language this person sees. With accounts it is theirs (empty = automatic, the browser's); without, the
 * machine's (`meta`). The cookie keeps pages with no signed-in account in step.
 */
export async function setLocaleAction(input: LocaleInput): Promise<ActionResult<Done>> {
  const result = await runAction(localeInput, input, (v, actor, _zone, t) => {
    if (actor.userId) setUserLocale(actor.userId, v.locale || null);
    else if (v.locale) setMeta(LOCALE_META_KEY, v.locale);
    else deleteMeta(LOCALE_META_KEY);
    const name = LOCALES.find((l) => l.code === v.locale)?.name;
    return { message: name ? t("preferences.language", { name }) : t("preferences.languageAuto") };
  });
  if (result.ok) {
    const jar = await cookies();
    if (input.locale) jar.set(LOCALE_COOKIE, input.locale, { path: "/", maxAge: 31536000, sameSite: "lax" });
    else jar.delete(LOCALE_COOKIE);
  }
  return result;
}

/**
 * Saves the arranged dashboard. With accounts it is this person's; without, the machine's (`meta`). The input is
 * normalized again on the server, so a stored layout never holds an unknown widget or a widget in a row too wide for it.
 */
export async function saveDashboardAction(input: DashboardLayoutInput): Promise<ActionResult<Done>> {
  return runAction(dashboardLayoutInput, input, (v, actor, _zone, t) => {
    const json = JSON.stringify(normalizeLayout(v));
    if (actor.userId) setUserDashboard(actor.userId, json);
    else setMeta(DASHBOARD_META_KEY, json);
    return { message: t("preferences.dashboardSaved") };
  });
}

/** Back to the default dashboard. */
export async function resetDashboardAction(): Promise<ActionResult<Done>> {
  return runAction(z.object({}), {}, (_v, actor, _zone, t) => {
    if (actor.userId) setUserDashboard(actor.userId, null);
    else deleteMeta(DASHBOARD_META_KEY);
    return { message: t("preferences.dashboardReset") };
  });
}
