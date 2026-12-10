import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import companiesUiConfig from "./playwright.cdb-companies-ui.config";

export default defineConfig(companiesUiConfig, {
  testDir: resolve(__dirname, "../../tests/cdb/tradeshows"),
  testMatch: "cdb-tradeshows-ui.specs.ts",
  outputDir: resolve(__dirname, "../../test-results/cdb-tradeshows-ui"),
  reporter: [
    [resolve(__dirname, "../../scripts/cdb-login-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/cdb-tradeshows-ui"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/cdb-tradeshows-ui-summary.json") }],
  ],
});
