import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import companiesUiConfig from "./playwright.cdb-companies-ui.config";

const config = defineConfig(companiesUiConfig, {
  testMatch: "cdb-post-companies.specs.ts",
  workers: 1,
  retries: 0,
  repeatEach: 1,
  outputDir: resolve(__dirname, "../../test-results/cdb-companies-post"),
  reporter: [
    [resolve(__dirname, "../../scripts/cdb-login-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/cdb-companies-post"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/cdb-companies-post-summary.json") }],
  ],
});
// defineConfig merges named projects; replace the final list to keep creation single-browser.
config.projects = companiesUiConfig.projects?.filter(project => project.name === "chromium");
export default config;
