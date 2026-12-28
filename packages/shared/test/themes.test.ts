import { describe, expect, test } from "bun:test";
import { contrast, DEFAULT_THEME, faviconSvg, isTheme, resolveTheme, THEMES, themeCss } from "../src/themes";

describe("themes", () => {
  test("ids are unique and the default is first", () => {
    const ids = THEMES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids[0]).toBe(DEFAULT_THEME);
  });

  test("unknown ids fall back to the default", () => {
    expect(isTheme("nord")).toBe(true);
    expect(isTheme("<script>")).toBe(false);
    expect(resolveTheme("nope")).toBe(DEFAULT_THEME);
    expect(resolveTheme(undefined)).toBe(DEFAULT_THEME);
    expect(resolveTheme("dracula")).toBe("dracula");
  });

  for (const t of THEMES) {
    for (const mode of ["light", "dark"] as const) {
      const p = t[mode];
      test(`${t.id} ${mode} is readable`, () => {
        expect(contrast(p.foreground, p.background)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(p.foreground, p.surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(p.mutedForeground, p.background)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(p.mutedForeground, p.muted)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(p.primaryForeground, p.primary)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(p.foreground, p.sidebar)).toBeGreaterThanOrEqual(4.5);
        for (const c of p.charts) expect(contrast(c, p.background)).toBeGreaterThanOrEqual(1.8);
      });
    }
  }

  test("apps/ui/src/themes.generated.css is up to date (run `bun run themes`)", async () => {
    const file = await Bun.file(new URL("../../../apps/ui/src/themes.generated.css", import.meta.url)).text();
    expect(file).toBe(themeCss());
  });

  test("apps/ui/public/favicons match the themes (run `bun run themes`)", async () => {
    for (const t of THEMES) {
      const file = await Bun.file(new URL(`../../../apps/ui/public/favicons/${t.id}.svg`, import.meta.url)).text();
      expect(file).toBe(faviconSvg(t));
    }
  });
});
