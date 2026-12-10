import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import companiesUiConfig from "./playwright.cdb-companies-ui.config";

export default defineConfig(companiesUiConfig, {
  testMatch: "cdb-search-and-dropdown-companies.specs.ts",
  outputDir: resolve(__dirname, "../../test-results/cdb-companies-search"),
  reporter: [
    [resolve(__dirname, "../../scripts/cdb-login-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/cdb-companies-search"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/cdb-companies-search-summary.json") }],
  ],
});
