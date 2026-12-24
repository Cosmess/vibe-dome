import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // Os testes usam o código-fonte do core, sem depender do build.
    alias: {
      "@vibe-dome/core": fileURLToPath(new URL("packages/core/src/index.ts", import.meta.url)),
      "@vibe-dome/hooks": fileURLToPath(new URL("packages/hooks/src/index.ts", import.meta.url)),
    },
  },
  test: {
    include: ["packages/*/test/**/*.test.ts", "benchmark/test/**/*.test.ts", "test/**/*.test.ts"],
    setupFiles: ["test/no-network.ts"],
    environment: "node",
  },
});
