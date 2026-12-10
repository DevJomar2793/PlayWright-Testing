import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import loginConfig from "./playwright.cdb-login.config";

// Reuse the GET setup's environment loading and credential redaction.
export default defineConfig(loginConfig, {
  testDir: resolve(__dirname, "../../tests/cdb/attendees"),
  testMatch: "cdb-post-attendees.specs.ts",
  outputDir: resolve(__dirname, "../../test-results/cdb-attendees-post"),
  // Each execution creates a record; avoid automatic duplicate submissions.
  workers: 1,
  retries: 0,
  repeatEach: 1,
  reporter: [
    [resolve(__dirname, "../../scripts/cdb-login-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/cdb-attendees-post"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/cdb-attendees-post-summary.json") }],
  ],
  use: {
    ...loginConfig.use,
    storageState: { cookies: [], origins: [] },
  },
});
