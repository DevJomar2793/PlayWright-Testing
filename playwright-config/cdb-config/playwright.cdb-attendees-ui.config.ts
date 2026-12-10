import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import loginConfig from "./playwright.cdb-login.config";

export default defineConfig(loginConfig, {
  testDir: resolve(__dirname, "../../tests/cdb/attendees"),
  testMatch: "cdb-attendees-web-mobile.specs.ts",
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
    launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] },
  },
});
