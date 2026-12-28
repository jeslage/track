import { spawn } from "node:child_process";

type RunOptions = { cwd?: string; env?: Record<string, string> };

/** Runs a command and returns trimmed stdout. Throws with stderr on a non-zero exit. Works on Node and Bun. */
export function run(cmd: string[], opts: RunOptions = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const [file, ...args] = cmd as [string, ...string[]];
    const proc = spawn(file, args, {
      cwd: opts.cwd,
      env: { ...process.env, ...opts.env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    proc.stdout.setEncoding("utf8").on("data", (d: string) => {
      stdout += d;
    });
    proc.stderr.setEncoding("utf8").on("data", (d: string) => {
      stderr += d;
    });
    proc.on("error", (e) => reject(e));
    proc.on("close", (code) => {
      if (code !== 0) reject(new Error(stderr.trim() || `${file} exited with code ${code}`));
      else resolve(stdout.trim());
    });
  });
}
