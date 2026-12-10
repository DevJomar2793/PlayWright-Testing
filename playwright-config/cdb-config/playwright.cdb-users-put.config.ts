import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import usersGetConfig from "./playwright.cdb-users-get.config";

export default defineConfig(usersGetConfig, {
  testMatch: "cdb-put-users.specs.ts",
  workers: 1,
  retries: 0,
  repeatEach: 1,
  outputDir: resolve(__dirname, "../../test-results/cdb-users-put"),
  reporter: [
    [resolve(__dirname, "../../scripts/cdb-login-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/cdb-users-put"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/cdb-users-put-summary.json") }],
  ],
});
