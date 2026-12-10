import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import loginConfig from "./playwright.cdb-login.config";

export default defineConfig(loginConfig, {
  testDir: resolve(__dirname, "../../tests/cdb/attendees"),
  testMatch: "cdb-attendees-search-and-dropdown.specs.ts",
  outputDir: resolve(__dirname, "../../test-results/cdb-attendees-search"),
  reporter: [
    [resolve(__dirname, "../../scripts/cdb-login-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/cdb-attendees-search"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/cdb-attendees-search-summary.json") }],
  ],
  use: {
    ...loginConfig.use,
    storageState: { cookies: [], origins: [] },
  },
});
