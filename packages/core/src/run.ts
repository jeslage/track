type RunOptions = { cwd?: string; env?: Record<string, string> };

/** Runs a command and returns trimmed stdout. Throws with stderr on a non-zero exit. */
export async function run(cmd: string[], opts: RunOptions = {}): Promise<string> {
  const proc = Bun.spawn(cmd, {
    cwd: opts.cwd,
    env: { ...process.env, ...opts.env },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  if (code !== 0) throw new Error(stderr.trim() || `${cmd[0]} exited with code ${code}`);
  return stdout.trim();
}
