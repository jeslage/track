import { select } from "@clack/prompts";
import { CLIENT_COLORS, clientColorHex } from "@track/core";
import pc from "picocolors";
import { guard } from "./ui";

/** Paints text in a client's palette color (truecolor). Plain text without a color or when colors are off (NO_COLOR, no TTY). */
export function paintClient(text: string, color: string | null | undefined): string {
  const hex = clientColorHex(color);
  if (!hex || !pc.isColorSupported) return text;
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  return `\x1b[38;2;${r};${g};${b}m${text}\x1b[39m`;
}

/** A painted `●`, or a dim `○` for clients without a color. */
export const clientDot = (color: string | null | undefined): string =>
  clientColorHex(color) ? paintClient("●", color) : pc.dim("○");

/** Asks for a palette color; `initial` is preselected. */
export async function pickColor(initial?: string | null): Promise<string> {
  return guard(
    await select({
      message: "Color",
      options: CLIENT_COLORS.map((c) => ({ value: c.name as string, label: `${clientDot(c.name)} ${c.name}` })),
      initialValue: initial ?? undefined,
    }),
  );
}
