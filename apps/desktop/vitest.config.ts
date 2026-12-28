import { defineConfig } from "vitest/config";

// One file at a time: every spec starts Electron, and on a fresh machine the first start downloads its binary, which two
// processes must not do at once.
export default defineConfig({
  test: { include: ["test/**/*.spec.ts"], testTimeout: 60_000, fileParallelism: false },
});
