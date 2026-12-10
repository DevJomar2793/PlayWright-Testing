import { defineConfig } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import usersGetConfig from "./playwright.cdb-users-get.config";

// Configure secrets before reporters and workers start; never print their values.
const generate = () => randomBytes(24).toString("base64url") + "aA1!";
const verifyExisting = process.env.QACDB_SET_PASSWORD_VERIFY_EXISTING === "1";
if (verifyExisting && !process.env.QACDB_QA_STAFF_PASSWORD) throw new Error("Verification-only mode requires the saved QA Staff password in .env.");
process.env.QACDB_SET_PASSWORD_NEW_PASSWORD ||= verifyExisting ? process.env.QACDB_QA_STAFF_PASSWORD : generate();
process.env.QACDB_SET_PASSWORD_WRONG_PASSWORD ||= generate();
process.env.QACDB_SET_PASSWORD_DENIED_PASSWORD ||= generate();
process.env.QACDB_SET_PASSWORD_SHORT_PASSWORD ||= "Qa1!xyz";
const values = [process.env.QACDB_SET_PASSWORD_NEW_PASSWORD, process.env.QACDB_SET_PASSWORD_WRONG_PASSWORD, process.env.QACDB_SET_PASSWORD_DENIED_PASSWORD];
if (new Set(values).size !== values.length || values.some(value => value.length < 8 || value.length > 1024) || process.env.QACDB_SET_PASSWORD_SHORT_PASSWORD.length !== 7) throw new Error("Configure distinct valid-length password candidates and a seven-character short candidate.");
execFileSync("git", ["check-ignore", "--quiet", ".env"], { cwd: resolve(__dirname, "../.."), stdio: "ignore" });

export default defineConfig(usersGetConfig, {
  testMatch: "cdb-set-new-user-password.specs.ts",
  timeout: 120_000,
  workers: 1,
  retries: 0,
  repeatEach: 1,
  outputDir: resolve(__dirname, "../../test-results/cdb-users-set-password"),
  reporter: [
    [resolve(__dirname, "../../scripts/cdb-login-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/cdb-users-set-password"), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/cdb-users-set-password-summary.json") }],
  ],
});
