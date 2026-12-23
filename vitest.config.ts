import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/*/test/**/*.test.ts", "benchmark/test/**/*.test.ts", "test/**/*.test.ts"],
    setupFiles: ["test/no-network.ts"],
    environment: "node",
  },
});
