import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import globalConfig from "../../playwright.config";

export default defineConfig({
  testDir: resolve(__dirname, "../../tests/sca"),
  testMatch: "landing.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  repeatEach: 1,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  outputDir: resolve(__dirname, "../../test-results/sca-landing"),
  reporter: [
    [resolve(__dirname, "../../scripts/sca-credential-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/sca-landing"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/sca-landing-summary.json") }],
  ],
  use: {
    ...globalConfig.use,
    baseURL: "https://www-test.scrapcatapp.com",
    storageState: { cookies: [], origins: [] },
    headless: true,
    viewport: { width: 1440, height: 900 },
    navigationTimeout: 30_000,
    screenshot: "only-on-failure",
    trace: "off",
    video: "off",
  },
  projects: globalConfig.projects?.map(project => ({
    ...project,
    use: { ...project.use, viewport: { width: 1440, height: 900 } },
  })),
});
