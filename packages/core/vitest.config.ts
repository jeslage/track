import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The same tests as `bun test`, run on Node: `bun:test` is aliased to vitest and the driver is better-sqlite3.
export default defineConfig({
  resolve: { alias: { "bun:test": "vitest" } },
  test: {
    include: ["test/**/*.test.ts"],
    setupFiles: [fileURLToPath(new URL("./test/setup.node.ts", import.meta.url))],
    // Each file sets TRACK_DB and module state: keep them apart.
    isolate: true,
  },
});
