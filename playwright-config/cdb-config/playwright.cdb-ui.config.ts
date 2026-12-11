import { resolve } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import globalConfig from "../../playwright.config";

export default defineConfig({
  testDir: resolve(__dirname, "../../tests/cdb"),
  testMatch: "cdb.landpage.web-mobile.specs.ts",
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: globalConfig.timeout,
  expect: { timeout: 10_000 },
  outputDir: resolve(__dirname, "../../test-results/cdb-ui-automation"),
  reporter: [
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/cdb-ui"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/cdb-ui-summary.json") }],
  ],
  use: {
    ...devices["Desktop Chrome"],
    headless: true,
    // Certificate exception is limited to this authorized staging suite.
    ignoreHTTPSErrors: true,
    // Keep normal scrollbars so tablet checks match the inspected browser layout.
    launchOptions: { slowMo: globalConfig.use?.launchOptions?.slowMo, ignoreDefaultArgs: ["--hide-scrollbars"] },
    storageState: { cookies: [], origins: [] },
    actionTimeout: 10_000,
    navigationTimeout: 60_000,
    trace: "retain-on-failure",
    screenshot: "off",
    video: "off",
  },
  projects: [{ name: "chromium" }],
});
