import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import tradeshowConfig from "./playwright.cdb-tradeshows-post.config";

export default defineConfig(tradeshowConfig, {
  testMatch: "cdb-put-tradeshows.specs.ts",
  workers: 1,
  retries: 0,
  repeatEach: 1,
  outputDir: resolve(__dirname, "../../test-results/cdb-tradeshows-put"),
  reporter: [
    [resolve(__dirname, "../../scripts/cdb-login-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/cdb-tradeshows-put"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/cdb-tradeshows-put-summary.json") }],
  ],
});
