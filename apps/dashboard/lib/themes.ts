// Color themes (Settings > Preferences). Pure: no db, no server-only, safe in the browser.
// A theme is a palette per mode (light/dark); `themeCss` turns them into the CSS variables the shadcn tokens in
// globals.css use. The default theme has no entry in the generated CSS: it is `:root` / `.dark` in globals.css.

/** What one mode of a theme decides. The rest of the tokens are derived from these in `tokensOf`. */
export type Palette = {
  background: string;
  foreground: string;
  /** Cards, popovers. */
  surface: string;
  muted: string;
  mutedForeground: string;
  border: string;
  primary: string;
  primaryForeground: string;
  /** Hover and secondary fills. */
  accent: string;
  destructive: string;
  sidebar: string;
  /** Five series colors that stay apart from each other. */
  charts: readonly [string, string, string, string, string];
};

export type Theme = { id: string; name: string; light: Palette; dark: Palette };

export const DEFAULT_THEME = "default";

export const THEMES: readonly Theme[] = [
  {
    id: DEFAULT_THEME,
    name: "Default",
    light: {
      background: "#ffffff",
      foreground: "#0a0a0a",
      surface: "#ffffff",
      muted: "#f5f5f5",
      mutedForeground: "#666666",
      border: "#e5e5e5",
      primary: "#2b3fd1",
      primaryForeground: "#f1f5ff",
      accent: "#f5f5f5",
      destructive: "#e7000b",
      sidebar: "#fafafa",
      charts: ["#8ec5ff", "#2b7fff", "#155dfc", "#1447e6", "#193cb8"],
    },
    dark: {
      background: "#0a0a0a",
      foreground: "#fafafa",
      surface: "#171717",
      muted: "#262626",
      mutedForeground: "#a1a1a1",
      border: "#2b2b2b",
      primary: "#193cb8",
      primaryForeground: "#f1f5ff",
      accent: "#262626",
      destructive: "#ff6467",
      sidebar: "#171717",
      charts: ["#8ec5ff", "#2b7fff", "#155dfc", "#1447e6", "#193cb8"],
    },
  },
  {
    id: "nord",
    name: "Nord",
    light: {
      background: "#eceff4",
      foreground: "#2e3440",
      surface: "#ffffff",
      muted: "#e5e9f0",
      mutedForeground: "#4c566a",
      border: "#d8dee9",
      primary: "#4c7399",
      primaryForeground: "#ffffff",
      accent: "#e5e9f0",
      destructive: "#b0414b",
      sidebar: "#e5e9f0",
      charts: ["#5e81ac", "#81a1c1", "#7f9d6a", "#c9a24b", "#a0799b"],
    },
    dark: {
      background: "#2e3440",
      foreground: "#eceff4",
      surface: "#3b4252",
      muted: "#434c5e",
      mutedForeground: "#c0c8d6",
      border: "#4c566a",
      primary: "#88c0d0",
      primaryForeground: "#2e3440",
      accent: "#434c5e",
      destructive: "#e08993",
      sidebar: "#272c36",
      charts: ["#88c0d0", "#81a1c1", "#a3be8c", "#ebcb8b", "#b48ead"],
    },
  },
  {
    id: "solarized",
    name: "Solarized",
    light: {
      background: "#fdf6e3",
      foreground: "#073642",
      surface: "#fffaf0",
      muted: "#eee8d5",
      mutedForeground: "#4a5f66",
      border: "#e3dcc5",
      primary: "#1f6fa8",
      primaryForeground: "#fdf6e3",
      accent: "#eee8d5",
      destructive: "#c0272a",
      sidebar: "#eee8d5",
      charts: ["#268bd2", "#2aa198", "#859900", "#b58900", "#d33682"],
    },
    dark: {
      background: "#002b36",
      foreground: "#eee8d5",
      surface: "#073642",
      muted: "#0a4352",
      mutedForeground: "#a3b3b5",
      border: "#18505e",
      primary: "#4aa3df",
      primaryForeground: "#002b36",
      accent: "#0a4352",
      destructive: "#f0615f",
      sidebar: "#00212b",
      charts: ["#268bd2", "#2aa198", "#859900", "#b58900", "#d33682"],
    },
  },
  {
    id: "dracula",
    name: "Dracula",
    light: {
      background: "#f8f8f2",
      foreground: "#282a36",
      surface: "#ffffff",
      muted: "#ecebe4",
      mutedForeground: "#5c5f77",
      border: "#dcdbd2",
      primary: "#6b46c1",
      primaryForeground: "#ffffff",
      accent: "#ecebe4",
      destructive: "#c9302c",
      sidebar: "#ecebe4",
      charts: ["#6b46c1", "#0d8aa6", "#1f9d55", "#c27c0e", "#d0407f"],
    },
    dark: {
      background: "#282a36",
      foreground: "#f8f8f2",
      surface: "#343746",
      muted: "#44475a",
      mutedForeground: "#bcc2e0",
      border: "#44475a",
      primary: "#bd93f9",
      primaryForeground: "#282a36",
      accent: "#44475a",
      destructive: "#ff6e6e",
      sidebar: "#21222c",
      charts: ["#bd93f9", "#8be9fd", "#50fa7b", "#f1fa8c", "#ff79c6"],
    },
  },
  {
    id: "github",
    name: "GitHub",
    light: {
      background: "#ffffff",
      foreground: "#1f2328",
      surface: "#ffffff",
      muted: "#f6f8fa",
      mutedForeground: "#59636e",
      border: "#d1d9e0",
      primary: "#0969da",
      primaryForeground: "#ffffff",
      accent: "#f6f8fa",
      destructive: "#cf222e",
      sidebar: "#f6f8fa",
      charts: ["#0969da", "#1a7f37", "#9a6700", "#8250df", "#bf3989"],
    },
    dark: {
      background: "#0d1117",
      foreground: "#e6edf3",
      surface: "#151b23",
      muted: "#212830",
      mutedForeground: "#9198a1",
      border: "#3d444d",
      primary: "#4493f8",
      primaryForeground: "#0d1117",
      accent: "#212830",
      destructive: "#f85149",
      sidebar: "#010409",
      charts: ["#4493f8", "#3fb950", "#d29922", "#ab7df8", "#db61a2"],
    },
  },
  {
    id: "gruvbox",
    name: "Gruvbox",
    light: {
      background: "#fbf1c7",
      foreground: "#3c3836",
      surface: "#f9f5d7",
      muted: "#ebdbb2",
      mutedForeground: "#665c54",
      border: "#d5c4a1",
      primary: "#9d5a05",
      primaryForeground: "#fbf1c7",
      accent: "#ebdbb2",
      destructive: "#9d0006",
      sidebar: "#ebdbb2",
      charts: ["#076678", "#79740e", "#b57614", "#8f3f71", "#af3a03"],
    },
    dark: {
      background: "#282828",
      foreground: "#ebdbb2",
      surface: "#3c3836",
      muted: "#504945",
      mutedForeground: "#d5c4a1",
      border: "#504945",
      primary: "#fabd2f",
      primaryForeground: "#282828",
      accent: "#504945",
      destructive: "#fb4934",
      sidebar: "#1d2021",
      charts: ["#83a598", "#b8bb26", "#fabd2f", "#d3869b", "#fe8019"],
    },
  },
  {
    id: "rose-pine",
    name: "Rosé Pine",
    light: {
      background: "#faf4ed",
      foreground: "#575279",
      surface: "#fffaf3",
      muted: "#f2e9e1",
      mutedForeground: "#5f5b77",
      border: "#dfdad9",
      primary: "#7a5f96",
      primaryForeground: "#ffffff",
      accent: "#f2e9e1",
      destructive: "#b4637a",
      sidebar: "#f2e9e1",
      charts: ["#286983", "#56949f", "#907aa9", "#d7827e", "#ea9d34"],
    },
    dark: {
      background: "#191724",
      foreground: "#e0def4",
      surface: "#1f1d2e",
      muted: "#26233a",
      mutedForeground: "#a09cbb",
      border: "#403d52",
      primary: "#c4a7e7",
      primaryForeground: "#191724",
      accent: "#26233a",
      destructive: "#eb6f92",
      sidebar: "#16141f",
      charts: ["#9ccfd8", "#31748f", "#c4a7e7", "#ebbcba", "#f6c177"],
    },
  },
];

export const THEME_IDS: readonly string[] = THEMES.map((t) => t.id);

export function isTheme(id: unknown): id is string {
  return typeof id === "string" && THEME_IDS.includes(id);
}

/** Unknown or missing ids give the default theme. */
export function resolveTheme(id: unknown): string {
  return isTheme(id) ? id : DEFAULT_THEME;
}

export function themeById(id: unknown): Theme {
  return THEMES.find((t) => t.id === id) ?? (THEMES[0] as Theme);
}

/** The shadcn token values one palette stands for (names without the leading `--`). */
export function tokensOf(p: Palette): Record<string, string> {
  return {
    background: p.background,
    foreground: p.foreground,
    card: p.surface,
    "card-foreground": p.foreground,
    popover: p.surface,
    "popover-foreground": p.foreground,
    primary: p.primary,
    "primary-foreground": p.primaryForeground,
    secondary: p.accent,
    "secondary-foreground": p.foreground,
    muted: p.muted,
    "muted-foreground": p.mutedForeground,
    accent: p.accent,
    "accent-foreground": p.foreground,
    destructive: p.destructive,
    border: p.border,
    input: p.border,
    ring: p.mutedForeground,
    "chart-1": p.charts[0],
    "chart-2": p.charts[1],
    "chart-3": p.charts[2],
    "chart-4": p.charts[3],
    "chart-5": p.charts[4],
    sidebar: p.sidebar,
    "sidebar-foreground": p.foreground,
    "sidebar-primary": p.primary,
    "sidebar-primary-foreground": p.primaryForeground,
    "sidebar-accent": p.accent,
    "sidebar-accent-foreground": p.foreground,
    "sidebar-border": p.border,
    "sidebar-ring": p.mutedForeground,
  };
}

function block(selector: string, p: Palette): string {
  const lines = Object.entries(tokensOf(p)).map(([k, v]) => `  --${k}: ${v};`);
  return `${selector} {\n${lines.join("\n")}\n}\n`;
}

/** The stylesheet for every theme but the default. `[data-theme]` (+ `.dark`) outranks `:root` / `.dark`. */
export function themeCss(): string {
  const parts = THEMES.filter((t) => t.id !== DEFAULT_THEME).flatMap((t) => [
    block(`html[data-theme="${t.id}"]`, t.light),
    block(`html[data-theme="${t.id}"].dark`, t.dark),
  ]);
  return `/* Generated by scripts/gen-themes.ts from lib/themes.ts. Do not edit. */\n\n${parts.join("\n")}`;
}

/**
 * The favicon of a theme (public/favicons/<id>.svg, written by `bun run themes`): the app icon with the theme's
 * primary color as the tile. The default keeps the original blue.
 */
export function faviconSvg(theme: Theme): string {
  const tile = theme.id === DEFAULT_THEME ? "#1447e6" : theme.light.primary;
  const ring = theme.id === DEFAULT_THEME ? "#ffffff" : theme.light.primaryForeground;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <title>track</title>
  <rect width="100" height="100" rx="22.5" fill="${tile}"/>
  <circle cx="50" cy="50" r="28" fill="none" stroke="${ring}" stroke-width="9.5"/>
</svg>
`;
}

// WCAG contrast, for the tests that keep every theme readable.
function channel(v: number) {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}
export function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
