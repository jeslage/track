import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { TrackError } from "@track/core";
import { serverConfigPath } from "@track/db";
import { createHttpTransport, type Transport } from "@track/sync";

/** Which server this machine syncs with, and the token for it. Lives outside the database, readable only by you. */
export type ServerLink = { url: string; token: string };

/** `https://track.example.com/` → `https://track.example.com`; anything that isn't a web address is refused. */
export function normalizeUrl(input: string): string {
  const text = input.trim().replace(/\/+$/, "");
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new TrackError(`'${input}' isn't a web address. Use the full one, e.g. https://track.example.com`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:")
    throw new TrackError(`'${input}' isn't a web address. Use the full one, e.g. https://track.example.com`);
  return url.origin + (url.pathname === "/" ? "" : url.pathname);
}

/** An address that isn't https and isn't this machine: what travels to it can be read on the way. */
export function isInsecure(url: string): boolean {
  const u = new URL(url);
  return u.protocol === "http:" && !["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
}

/** The stored link, or undefined when this machine isn't logged in. */
export function readLink(): ServerLink | undefined {
  let text: string;
  try {
    text = readFileSync(serverConfigPath(), "utf8");
  } catch {
    return undefined;
  }
  try {
    const data = JSON.parse(text) as Partial<ServerLink>;
    if (typeof data.url === "string" && typeof data.token === "string") return { url: data.url, token: data.token };
  } catch {}
  throw new TrackError(`${serverConfigPath()} is damaged. Run \`track login\` again.`);
}

export function writeLink(link: ServerLink) {
  const path = serverConfigPath();
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(path, `${JSON.stringify(link, null, 2)}\n`, { mode: 0o600 });
  chmodSync(path, 0o600); // also when the file existed with looser rights
}

export function removeLink(): boolean {
  try {
    readFileSync(serverConfigPath());
  } catch {
    return false;
  }
  rmSync(serverConfigPath());
  return true;
}

export const transportFor = (link: ServerLink, timeoutMs?: number): Transport =>
  createHttpTransport({ url: link.url, token: link.token, timeoutMs });
