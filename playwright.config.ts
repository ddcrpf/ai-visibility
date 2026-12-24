import { defineConfig, devices } from "@playwright/test"

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: true,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    ...devices["Desktop Chrome"],
  },
  webServer: {
    command: "npm run build && npm run start -- --hostname 127.0.0.1 --port 3100",
    url: "http://127.0.0.1:3100/overview",
    reuseExistingServer: false,
    env: {
      APP_SAMPLE_REPORT: "true",
      APP_COMMONS: "true",
      DATABASE_URL: process.env.COMMONS_E2E_DATABASE_URL ?? "postgresql://answerledger:answerledger@127.0.0.1:5432/answerledger_e2e",
    },
    timeout: 180_000,
  },
})
