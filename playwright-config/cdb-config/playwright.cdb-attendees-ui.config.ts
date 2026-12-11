import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import loginConfig from "./playwright.cdb-login.config";
import globalConfig from "../../playwright.config";

export default defineConfig(loginConfig, {
  testDir: resolve(__dirname, "../../tests/cdb/attendees"),
  testMatch: "cdb-attendees-web-mobile.specs.ts",
  projects: globalConfig.projects,
  outputDir: resolve(__dirname, "../../test-results/cdb-attendees-ui"),
  reporter: [
    [resolve(__dirname, "../../scripts/cdb-login-redactor.ts")],
    ["list"],
    [
      "html",
      {
        outputFolder: resolve(
          __dirname,
          "../../playwright-report/cdb-attendees-ui",
        ),
        open: "never",
      },
    ],
    [
      "json",
      {
        outputFile: resolve(
          __dirname,
          "../../test-results/cdb-attendees-ui-summary.json",
        ),
      },
    ],
  ],
  use: {
    ...loginConfig.use,
    // Staging certificate exception, isolated from production configurations.
    ignoreHTTPSErrors: true,
    launchOptions: {
      ...loginConfig.use?.launchOptions,
      ignoreDefaultArgs: ["--hide-scrollbars"],
    },
  },
});
