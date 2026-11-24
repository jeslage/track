/** Client color palette: a name is stored in `clients.color`, the hex is what the apps render. Mid-tones that read on light and dark backgrounds. */
export const CLIENT_COLORS = [
  { name: "red", hex: "#ef4444" },
  { name: "orange", hex: "#f97316" },
  { name: "amber", hex: "#f59e0b" },
  { name: "green", hex: "#22c55e" },
  { name: "teal", hex: "#14b8a6" },
  { name: "cyan", hex: "#06b6d4" },
  { name: "blue", hex: "#3b82f6" },
  { name: "violet", hex: "#8b5cf6" },
  { name: "pink", hex: "#ec4899" },
  { name: "slate", hex: "#64748b" },
  { name: "yellow", hex: "#eab308" },
  { name: "lime", hex: "#84cc16" },
  { name: "emerald", hex: "#10b981" },
  { name: "sky", hex: "#0ea5e9" },
  { name: "indigo", hex: "#6366f1" },
  { name: "purple", hex: "#a855f7" },
  { name: "fuchsia", hex: "#d946ef" },
  { name: "rose", hex: "#f43f5e" },
] as const;

export type ClientColorName = (typeof CLIENT_COLORS)[number]["name"];

export const isClientColor = (name: string | null | undefined): name is ClientColorName =>
  CLIENT_COLORS.some((c) => c.name === name);

/** The hex for a stored color name; undefined for none or an unknown (legacy) value. */
export const clientColorHex = (name: string | null | undefined): string | undefined =>
  CLIENT_COLORS.find((c) => c.name === name)?.hex;
