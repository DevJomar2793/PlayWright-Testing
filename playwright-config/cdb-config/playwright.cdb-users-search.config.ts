import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import usersGetConfig from "./playwright.cdb-users-get.config";

export default defineConfig(usersGetConfig, {
  testMatch: "cdb-search-and-dropdown-users.specs.ts",
  workers: 1,
  retries: 0,
  repeatEach: 1,
  outputDir: resolve(__dirname, "../../test-results/cdb-users-search"),
  reporter: [
    [resolve(__dirname, "../../scripts/cdb-login-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/cdb-users-search"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/cdb-users-search-summary.json") }],
  ],
});
