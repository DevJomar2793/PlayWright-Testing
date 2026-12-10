import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import tradeshowsUiConfig from "./playwright.cdb-tradeshows-ui.config";

export default defineConfig(tradeshowsUiConfig, {
  testMatch: "cdb-post-tradeshows.specs.ts",
  workers: 1,
  retries: 0,
  repeatEach: 1,
  outputDir: resolve(__dirname, "../../test-results/cdb-tradeshows-post"),
  reporter: [
    [resolve(__dirname, "../../scripts/cdb-login-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/cdb-tradeshows-post"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/cdb-tradeshows-post-summary.json") }],
  ],
});
