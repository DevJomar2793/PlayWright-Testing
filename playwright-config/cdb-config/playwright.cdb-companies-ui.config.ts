import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import loginConfig from "./playwright.cdb-login.config";
import globalConfig from "../../playwright.config";

export default defineConfig(loginConfig, {
  testDir: resolve(__dirname, "../../tests/cdb/companies"),
  testMatch: "cdb-companies.web-mobile.specs.ts",
  projects: globalConfig.projects,
  outputDir: resolve(__dirname, "../../test-results/cdb-companies-ui"),
  reporter: [
    [resolve(__dirname, "../../scripts/cdb-login-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/cdb-companies-ui"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/cdb-companies-ui-summary.json") }],
  ],
  use: {
    ...loginConfig.use,
    // Restrict the certificate exception to this staging-only suite.
    ignoreHTTPSErrors: true,
    storageState: { cookies: [], origins: [] },
    launchOptions: { ...loginConfig.use?.launchOptions, ignoreDefaultArgs: ["--hide-scrollbars"] },
  },
});
