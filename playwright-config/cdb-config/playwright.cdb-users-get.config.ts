import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import companiesUiConfig from "./playwright.cdb-companies-ui.config";

const config = defineConfig(companiesUiConfig, {
  testDir: resolve(__dirname, "../../tests/cdb/users"),
  testMatch: "cdb-get-users.specs.ts",
  workers: 1,
  retries: 0,
  repeatEach: 1,
  outputDir: resolve(__dirname, "../../test-results/cdb-users-get"),
  reporter: [
    [resolve(__dirname, "../../scripts/cdb-login-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/cdb-users-get"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/cdb-users-get-summary.json") }],
  ],
  use: { ...companiesUiConfig.use, locale: "en-US", timezoneId: "Asia/Manila", trace: "off", video: "off", screenshot: "off" },
});
// Replace the merged list to preserve single-browser user mutation suites downstream.
config.projects = companiesUiConfig.projects?.filter(project => project.name === "chromium");
export default config;
