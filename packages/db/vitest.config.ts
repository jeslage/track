import { defineConfig } from "vitest/config";

// Runs the Node-only tests (`test-node/*.spec.ts`): the suites in `test/` are bun:test and run under Bun.
export default defineConfig({ test: { include: ["test-node/**/*.spec.ts"] } });
