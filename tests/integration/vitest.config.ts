import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("../../src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: [
      "tests/integration/measurement-burst.test.ts",
      "tests/integration/worker-runner.test.ts",
      "tests/integration/snapshot-builder.test.ts",
      "tests/integration/journey-capacity.test.ts",
      "tests/integration/worker-slots.test.ts",
      "tests/integration/tracking-schedule.test.ts",
      "tests/integration/question-library.test.ts",
      "tests/integration/quickstart-updated-at.test.ts",
    ],
    testTimeout: 120_000,
  },
})
