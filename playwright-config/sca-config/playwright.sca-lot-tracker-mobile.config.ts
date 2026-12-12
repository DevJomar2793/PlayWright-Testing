import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import * as dotenv from "dotenv";
import globalConfig from "../../playwright.config";

dotenv.config({ path: resolve(__dirname, "../../.env"), quiet: true });
// Keep the original matrix report when rechecking previously blocked cases.
const reportSuffixes: Record<string, string> = {
  recheck: "-recheck",
  "locator-retest": "-locator-retest",
  "locator-retest-landscape": "-locator-retest-landscape",
  "locator-retest-scroll": "-locator-retest-scroll",
  "manual-review": "-manual-review",
  "status-badge-320": "-status-badge-320",
  "status-badge-320-ignored": "-status-badge-320-ignored",
};
const reportName = "sca-lot-tracker-mobile" + (reportSuffixes[process.env.SCA_REPORT_RUN ?? ""] ?? "");
const sizes = [
  { name: "mobile-320", width: 320, height: 844 },
  { name: "mobile-375", width: 375, height: 844 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "mobile-425", width: 425, height: 844 },
  { name: "mobile-landscape", width: 844, height: 390 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "desktop-1280", width: 1280, height: 844 },
];
export default defineConfig({
  testDir: resolve(__dirname, "../../tests/sca/mobile-view"),
  testMatch: "lot-tracker-ab-221-mobile.specs.ts",
  workers: 1, retries: 0, repeatEach: 1, fullyParallel: false,
  forbidOnly: !!process.env.CI, timeout: globalConfig.timeout,
  expect: { timeout: 20_000 },
  outputDir: resolve(__dirname, "../../test-results/" + reportName),
  reporter: [
    [resolve(__dirname, "../../scripts/sca-credential-redactor.ts")],
    ["list"],
    ["html", { outputFolder: resolve(__dirname, "../../playwright-report/" + reportName), open: "never" }],
    ["json", { outputFile: resolve(__dirname, "../../test-results/" + reportName + "-summary.json") }],
  ],
  use: { headless: true, launchOptions: { slowMo: globalConfig.use?.launchOptions?.slowMo }, actionTimeout: 20_000, navigationTimeout: 60_000, trace: "off", video: "off", screenshot: "off" },
  // Select a browser across all sizes with --project='edge-*', for example.
  projects: globalConfig.projects?.flatMap(browser => sizes.map(size => ({
    name: `${browser.name}-${size.name}`,
    use: {
      ...browser.use,
      viewport: { width: size.width, height: size.height },
      // Preserve mobile emulation; Firefox does not support isMobile: true.
      isMobile: !size.name.startsWith("desktop"),
      hasTouch: !size.name.startsWith("desktop"),
    },
  }))),
});
