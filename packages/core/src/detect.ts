import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { run } from "./run";

export type Candidate = { source: "git origin" | "package.json" | "composer.json" | "folder"; value: string };
export type Detected = { root: string; branch?: string; slug?: string; candidates: Candidate[] };

/** Splits https://host/o/r, git@host:o/r.git and ssh://git@host/o/r into host + repo path. */
export function parseRemote(url: string): { host: string; path: string } | undefined {
  const m =
    url.match(/^https?:\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\/(.+?)(?:\.git)?\/?$/) ??
    url.match(/^ssh:\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\/(.+?)(?:\.git)?$/) ??
    url.match(/^(?:[\w.-]+@)?([\w.-]+):(?!\/)(.+?)(?:\.git)?$/);
  return m ? { host: m[1]!, path: m[2]! } : undefined;
}

const git = (cwd: string, ...args: string[]) => run(["git", ...args], { cwd }).catch(() => "");

function readJsonName(file: string): string | undefined {
  if (!existsSync(file)) return undefined;
  try {
    const name = JSON.parse(readFileSync(file, "utf8")).name;
    return typeof name === "string" && name ? name : undefined;
  } catch {
    return undefined;
  }
}

/** Everything we can tell about the project in `cwd`: git root, origin slug and name candidates. */
export async function detect(cwd = process.cwd()): Promise<Detected> {
  const root = (await git(cwd, "rev-parse", "--show-toplevel")) || cwd;
  const inRepo = root !== cwd || existsSync(join(cwd, ".git"));
  const [origin, branch] = inRepo
    ? await Promise.all([
        git(root, "config", "--get", "remote.origin.url"),
        git(root, "rev-parse", "--abbrev-ref", "HEAD"),
      ])
    : ["", ""];

  const candidates: Candidate[] = [];
  const slug = (origin && parseRemote(origin)?.path) || undefined;
  if (slug) candidates.push({ source: "git origin", value: slug });
  const pkg = readJsonName(join(root, "package.json"));
  if (pkg) candidates.push({ source: "package.json", value: pkg });
  const composer = readJsonName(join(root, "composer.json"));
  if (composer) candidates.push({ source: "composer.json", value: composer });
  candidates.push({ source: "folder", value: basename(root) });

  return { root, branch: branch && branch !== "HEAD" ? branch : undefined, slug, candidates };
}

/** "acme/my-site", "@acme/my-site", "my_site" → "my-site" → "My Site". */
export function prettyName(raw: string): string {
  const last = raw.split("/").pop() ?? raw;
  return last
    .replace(/[-_.]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}
