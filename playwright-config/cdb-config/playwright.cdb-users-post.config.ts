import { defineConfig } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import usersGetConfig from "./playwright.cdb-users-get.config";

// Set before reporters and workers start so the generated password is redacted.
process.env.QACDB_NEW_USER_PASSWORD ||= randomBytes(24).toString("base64url") + "aA1!";
const reportName = process.env.QACDB_USERS_POST_VERIFY_EXISTING ? "cdb-users-post-verification" : "cdb-users-post";

export default defineConfig(usersGetConfig, {
  testMatch: "cdb-post-users.specs.ts",
  workers: 1,
  retries: 0,
  repeatEach: 1,
  outputDir: resolve(__dirname, "../../test-results/" + reportName),
  reporter: [
    [resolve(__dirname, "../../scripts/cdb-login-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/" + reportName), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/" + reportName + "-summary.json") }],
  ],
});
