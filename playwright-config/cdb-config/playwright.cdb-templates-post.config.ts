import { defineConfig } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import loginConfig from "./playwright.cdb-login.config";

process.env.QA_TEMPLATE_NAME ||= `QA Template POST ${Date.now()} ${randomUUID().slice(0, 8)}`;
if (!process.env.QA_TEMPLATE_NAME.startsWith("QA ") || process.env.QA_TEMPLATE_NAME.length > 100) throw new Error("QA_TEMPLATE_NAME must start with 'QA ' and contain at most 100 characters.");

const config = defineConfig(loginConfig, {
  testDir: resolve(__dirname, "../../tests/cdb/templates"),
  testMatch: "cdb-post-templates.specs.ts",
  workers: 1,
  retries: 0,
  repeatEach: 1,
  outputDir: resolve(__dirname, "../../test-results/cdb-templates-post"),
  reporter: [
    [resolve(__dirname, "../../scripts/cdb-login-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/cdb-templates-post"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/cdb-templates-post-summary.json") }],
  ],
  use: { ...loginConfig.use, ignoreHTTPSErrors: true, storageState: { cookies: [], origins: [] } },
});
// Replace the final project list so creation cannot run once per browser.
config.projects = [{ name: "chromium" }];
export default config;
