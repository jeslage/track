import { cancel, isCancel, log, spinner } from "@clack/prompts";
import pc from "picocolors";

/** Unwraps a clack prompt result, exiting cleanly on Ctrl-C. */
export function guard<T>(value: T): Exclude<T, symbol> {
  if (isCancel(value)) {
    cancel("Cancelled.");
    process.exit(0);
  }
  return value as Exclude<T, symbol>;
}

export function fail(message: string): never {
  log.error(message);
  process.exit(1);
}

export function printTable(headers: string[], rows: string[][]) {
  const width = (s: string) => Bun.stringWidth(s);
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => width(r[i]!))));
  const line = (cells: string[]) =>
    cells
      .map((c, i) => c + " ".repeat(widths[i]! - width(c)))
      .join("  ")
      .trimEnd();
  console.log(pc.bold(line(headers)));
  for (const row of rows) console.log(line(row));
}

/** Runs `fn` behind a spinner. Stops with `done` (or the returned string) and exits on error. */
export async function task<T>(
  message: string,
  fn: (s: ReturnType<typeof spinner>) => Promise<T>,
  done?: string | ((result: T) => string),
): Promise<T> {
  const s = spinner();
  s.start(message);
  try {
    const result = await fn(s);
    s.stop(typeof done === "function" ? done(result) : (done ?? message));
    return result;
  } catch (e) {
    s.error(message);
    fail((e as Error).message);
  }
}
