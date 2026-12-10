import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import loginConfig from "./playwright.cdb-login.config";

// Reuse environment loading, Chromium settings, and credential redaction.
export default defineConfig(loginConfig, {
  testDir: resolve(__dirname, "../../tests/cdb/attendees"),
  testMatch: "cdb-get-attendees.specs.ts",
  outputDir: resolve(__dirname, "../../test-results/cdb-attendees-get"),
  reporter: [
    [resolve(__dirname, "../../scripts/cdb-login-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/cdb-attendees-get"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/cdb-attendees-get-summary.json") }],
  ],
  use: {
    ...loginConfig.use,
    storageState: { cookies: [], origins: [] },
  },
});
