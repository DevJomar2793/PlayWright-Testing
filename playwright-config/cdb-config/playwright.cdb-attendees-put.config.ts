import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import loginConfig from "./playwright.cdb-login.config";

// Reuse environment loading, Chromium settings, and credential redaction.
export default defineConfig(loginConfig, {
  testDir: resolve(__dirname, "../../tests/cdb/attendees"),
  testMatch: "cdb-put-attendees.specs.ts",
  outputDir: resolve(__dirname, "../../test-results/cdb-attendees-put"),
  workers: 1,
  retries: 0,
  repeatEach: 1,
  reporter: [
    [resolve(__dirname, "../../scripts/cdb-login-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/cdb-attendees-put"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/cdb-attendees-put-summary.json") }],
  ],
  use: {
    ...loginConfig.use,
    // This suite targets staging, whose certificate may use an untrusted CA.
    ignoreHTTPSErrors: true,
    storageState: { cookies: [], origins: [] },
  },
});
