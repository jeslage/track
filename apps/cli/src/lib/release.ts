import { createHash } from "node:crypto";
import { chmodSync, renameSync, rmSync, writeFileSync } from "node:fs";

/** Where releases are published. `TRACK_RELEASE_BASE` points at a mirror (or, in tests, a local server). */
export const RELEASE_BASE = "https://github.com/jeslage/track/releases";
export const releaseBase = () => (process.env.TRACK_RELEASE_BASE?.trim() || RELEASE_BASE).replace(/\/+$/, "");

const PLATFORMS: Record<string, string> = { darwin: "darwin", linux: "linux" };
const ARCHES: Record<string, string> = { arm64: "arm64", x64: "x64" };

/** The release file for this machine: `track-darwin-arm64`, `track-linux-x64`, … */
export function assetName(platform: string = process.platform, arch: string = process.arch): string {
  const os = PLATFORMS[platform];
  const cpu = ARCHES[arch];
  if (!os || !cpu) throw new Error(`There is no prebuilt track for ${platform}/${arch}. Build it from source instead.`);
  return `track-${os}-${cpu}`;
}

/** `SHA256SUMS` as `sha256sum` writes it (`<hex>  <name>`, a `*` before the name means binary mode). */
export function parseChecksums(text: string): Map<string, string> {
  const sums = new Map<string, string>();
  for (const line of text.split("\n")) {
    const m = /^([0-9a-fA-F]{64})\s+\*?(\S+)\s*$/.exec(line);
    if (m) sums.set(m[2] as string, (m[1] as string).toLowerCase());
  }
  return sums;
}

type Parsed = { nums: [number, number, number]; pre: string | null };
function parseVersion(version: string): Parsed | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(version.trim());
  return m ? { nums: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ?? null } : null;
}

/** Negative when `a` is older than `b`, positive when newer, 0 when equal. A pre-release is older than its release. */
export function compareVersions(a: string, b: string): number {
  const [x, y] = [parseVersion(a), parseVersion(b)];
  if (!x || !y) throw new Error(`'${x ? b : a}' isn't a version like 1.2.3.`);
  for (let i = 0; i < 3; i++) {
    const d = (x.nums[i] as number) - (y.nums[i] as number);
    if (d !== 0) return d;
  }
  if (x.pre === y.pre) return 0;
  if (x.pre === null) return 1;
  if (y.pre === null) return -1;
  const [p, q] = [x.pre.split("."), y.pre.split(".")];
  for (let i = 0; i < Math.max(p.length, q.length); i++) {
    const [s, t] = [p[i], q[i]];
    if (s === undefined) return -1;
    if (t === undefined) return 1;
    const [n, m] = [/^\d+$/.test(s) ? Number(s) : null, /^\d+$/.test(t) ? Number(t) : null];
    if (n !== null && m !== null && n !== m) return n - m;
    if (n !== null && m === null) return -1;
    if (n === null && m !== null) return 1;
    if (n === null && s !== t) return s < t ? -1 : 1;
  }
  return 0;
}

/** The tag of the newest release (`v0.3.0`), found through the redirect of `<base>/latest` (no API limits apply). */
export async function latestTag(base = releaseBase(), fetchImpl: typeof fetch = fetch): Promise<string> {
  const res = await fetchImpl(`${base}/latest`, { redirect: "manual" });
  const location = res.headers.get("location");
  const tag = location?.split("/").filter(Boolean).pop();
  if (!tag || ![301, 302, 303, 307, 308].includes(res.status))
    throw new Error("Couldn't find the latest release (is there one yet?).");
  return decodeURIComponent(tag);
}

async function download(url: string, fetchImpl: typeof fetch): Promise<Uint8Array> {
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error(`Download failed (${res.status}): ${url}`);
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * Downloads the release file for `asset`, checks it against the release's `SHA256SUMS`, and puts it at `target`
 * (written next to it and renamed, so a running track isn't overwritten in place). Nothing is replaced if any step fails.
 */
export async function installRelease(opts: {
  tag: string;
  asset: string;
  target: string;
  base?: string;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  const base = opts.base ?? releaseBase();
  const fetchImpl = opts.fetchImpl ?? fetch;
  const at = `${base}/download/${encodeURIComponent(opts.tag)}`;
  const [sums, bytes] = await Promise.all([
    download(`${at}/SHA256SUMS`, fetchImpl),
    download(`${at}/${opts.asset}`, fetchImpl),
  ]);
  const expected = parseChecksums(new TextDecoder().decode(sums)).get(opts.asset);
  if (!expected) throw new Error(`${opts.asset} isn't listed in the release's SHA256SUMS.`);
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== expected) throw new Error(`The download of ${opts.asset} is damaged (checksum mismatch). Try again.`);
  const staged = `${opts.target}.new`;
  try {
    writeFileSync(staged, bytes);
    chmodSync(staged, 0o755);
    renameSync(staged, opts.target);
  } catch (e) {
    rmSync(staged, { force: true });
    throw e;
  }
}
