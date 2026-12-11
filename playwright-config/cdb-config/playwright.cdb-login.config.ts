import { defineConfig, devices } from "@playwright/test";
import * as dotenv from "dotenv";
import { resolve } from "node:path";
import globalConfig from "../../playwright.config";

// Environment variables take precedence over the ignored local .env file.
dotenv.config({ path: resolve(__dirname, "../../.env"), quiet: true });

export default defineConfig({
  testDir: resolve(__dirname, "../../tests/cdb/login"),
  testMatch: "cdb.login.specs.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: globalConfig.timeout,
  expect: { timeout: 15_000 },
  outputDir: resolve(__dirname, "../../test-results/cdb-login"),
  reporter: [
    // Redact credential values before the other reporters receive step details.
    [resolve(__dirname, "../../scripts/cdb-login-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../artifacts/cdb-login-report"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../artifacts/cdb-login-results.json") }],
  ],
  use: {
    ...devices["Desktop Chrome"],
    headless: true,
    launchOptions: { slowMo: globalConfig.use?.launchOptions?.slowMo },
    actionTimeout: 15_000,
    navigationTimeout: 60_000,
    trace: "off",
    video: "off",
    screenshot: "off",
  },
  projects: [{ name: "chromium" }],
});
