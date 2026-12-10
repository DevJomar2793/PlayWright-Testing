import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import tradeshowsUiConfig from "./playwright.cdb-tradeshows-ui.config";

export default defineConfig(tradeshowsUiConfig, {
  testMatch: "cdb-get-tradeshows.specs.ts",
  outputDir: resolve(__dirname, "../../test-results/cdb-tradeshows-get"),
  reporter: [
    [resolve(__dirname, "../../scripts/cdb-login-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/cdb-tradeshows-get"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/cdb-tradeshows-get-summary.json") }],
  ],
});
