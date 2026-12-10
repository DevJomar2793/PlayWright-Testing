import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import companiesUiConfig from "./playwright.cdb-companies-ui.config";

export default defineConfig(companiesUiConfig, {
  testMatch: "cdb-get-companies.specs.ts",
  outputDir: resolve(__dirname, "../../test-results/cdb-companies-get"),
  reporter: [
    [resolve(__dirname, "../../scripts/cdb-login-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/cdb-companies-get"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/cdb-companies-get-summary.json") }],
  ],
});
