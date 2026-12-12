import { defineConfig, devices } from "@playwright/test";
import * as dotenv from "dotenv";
import { resolve } from "node:path";

dotenv.config({ path: resolve(__dirname, ".env"), quiet: true });

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: resolve(__dirname, "tests"),
  /* Run tests in files in parallel */
  fullyParallel: true,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Opt out of parallel tests on CI. */
  workers: process.env.CI ? 1 : undefined,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: [
    ["html", { outputFolder: resolve(__dirname, "playwright-report") }],
  ],
  outputDir: resolve(__dirname, "test-results"),
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('')`. */
    // baseURL: 'http://localhost:3000',

    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: "on-first-retry",
    browserName: "chromium",
    actionTimeout: 15000,
    navigationTimeout: 60000,
    headless: false,
    launchOptions: {
      slowMo: 500, // Shared three-second delay for default, CDB, and SCA browser actions.
    },
  },

  timeout: 600_000,

  /* Run all browsers by default, or select browsers with --project=<name>.
   * Test-level viewport overrides remain independent of browser selection.
   */
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },

    {
      name: "chrome",
      use: { ...devices["Desktop Chrome"], channel: "chrome" },
    },

    {
      name: "edge",
      use: { ...devices["Desktop Edge"], channel: "msedge" },
    },

    {
      name: "firefox",
      use: { ...devices["Desktop Firefox"], browserName: "firefox" },
    },

    {
      name: "webkit",
      use: { ...devices["Desktop Safari"], browserName: "webkit" },
    },

    /* Test against mobile viewports. */
    // {
    //   name: 'Mobile Chrome',
    //   use: { ...devices['Pixel 5'] },
    // },
    // {
    //   name: 'Mobile Safari',
    //   use: { ...devices['iPhone 12'] },
    // },
  ],

  /* Run your local dev server before starting the tests */
  // webServer: {
  //   command: 'npm run start',
  //   url: 'http://localhost:3000',
  //   reuseExistingServer: !process.env.CI,
  // },
});
