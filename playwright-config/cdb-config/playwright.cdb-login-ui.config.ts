import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";
import uiConfig from "./playwright.cdb-ui.config";

export default defineConfig(uiConfig, {
  testDir: resolve(__dirname, "../../tests/cdb/login"),
  testMatch: "cdb.design.web-mobile.specs.ts",
  outputDir: resolve(__dirname, "../../test-results/cdb-login-ui"),
  reporter: [
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/cdb-login-ui"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/cdb-login-ui-summary.json") }],
  ],
});
