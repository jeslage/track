import { defineConfig } from "vitest/config";

// Node-only checks (`test-node/*.spec.ts`): the suites in `test/` are bun:test and run under Bun.
export default defineConfig({ test: { include: ["test-node/**/*.spec.ts"], testTimeout: 30_000 } });
