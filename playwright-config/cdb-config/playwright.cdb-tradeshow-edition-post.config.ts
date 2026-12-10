import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import tradeshowConfig from "./playwright.cdb-tradeshows-post.config";

export default defineConfig(tradeshowConfig, {
  testMatch: "cdb-post-tradeshow-edition.specs.ts",
  workers: 1,
  retries: 0,
  repeatEach: 1,
  outputDir: resolve(__dirname, "../../test-results/cdb-tradeshow-edition-post"),
  reporter: [
    [resolve(__dirname, "../../scripts/cdb-login-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/cdb-tradeshow-edition-post"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/cdb-tradeshow-edition-post-summary.json") }],
  ],
});
