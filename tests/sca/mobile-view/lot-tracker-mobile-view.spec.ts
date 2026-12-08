import { writeFile } from "node:fs/promises";
import {
  expect,
  test,
  type FrameLocator,
  type Locator,
  type Page,
  type TestInfo,
} from "@playwright/test";

const APP_URL = "https://www-test.scrapcatapp.com/";
const VIEWPORT_HEIGHT = 844;
const VIEWPORT_WIDTHS = [320, 375, 425, 576, 768, 992, 1024, 1280, 1440];
const UI_TIMEOUT = 60000;

// Store the measurements and layout issues for one section at one screen width.
type ViewportResult = {
  section: string;
  width: number;
  pageMetrics: { contentWidth: number; viewportWidth: number };
  trackerMetrics: { contentWidth: number; viewportWidth: number };
  contentVisible: boolean;
  contentBounds: {
    left: number;
    right: number;
    viewportWidth: number;
    clipped: boolean;
  };
  controls: { name: string; visible: boolean }[];
  closeVisible: boolean;
  closeEnabled: boolean;
  tables: {
    scrollWidth: number;
    viewportWidth: number;
    hasHorizontalScrollContainer: boolean;
  }[];
  issues: string[];
};

type ResponsiveOptions = {
  requireClose: boolean;
  requireTable: boolean;
  controls?: { name: string; locator: Locator }[];
};

// Check each screen width and collect issues so the final report includes them all.
async function checkResponsiveViewports(
  page: Page,
  trackerFrame: FrameLocator,
  testInfo: TestInfo,
  section: string,
  sectionSlug: string,
  content: Locator,
  options: ResponsiveOptions,
): Promise<ViewportResult[]> {
  const results: ViewportResult[] = [];

  // Resize the page before collecting screenshots and layout measurements.
  for (const width of VIEWPORT_WIDTHS) {
    await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
    expect(page.viewportSize()).toEqual({ width, height: VIEWPORT_HEIGHT });

    const screenshotPath = testInfo.outputPath(
      `${sectionSlug}-${width}px.png`,
    );
    await page.screenshot({ path: screenshotPath });
    await testInfo.attach(`${sectionSlug}-${width}px`, {
      path: screenshotPath,
      contentType: "image/png",
    });

    // Measure horizontal overflow in both the outer page and the embedded tracker.
    const pageMetrics = await page.locator("body").evaluate((body) => {
      const document = body.ownerDocument;
      return {
        contentWidth: Math.max(
          body.scrollWidth,
          document.documentElement.scrollWidth,
        ),
        viewportWidth:
          document.defaultView?.innerWidth ??
          document.documentElement.clientWidth,
      };
    });
    const trackerMetrics = await trackerFrame
      .locator("body")
      .evaluate((body) => {
        const document = body.ownerDocument;
        return {
          contentWidth: Math.max(
            body.scrollWidth,
            document.documentElement.scrollWidth,
          ),
          viewportWidth:
            document.defaultView?.innerWidth ??
            document.documentElement.clientWidth,
        };
      });
    // Wide tables need a parent container that allows horizontal scrolling.
    const tables = await trackerFrame.locator("table").evaluateAll((elements) =>
      elements.map((table) => {
        const document = table.ownerDocument;
        const viewportWidth =
          document.defaultView?.innerWidth ??
          document.documentElement.clientWidth;
        let ancestor = table.parentElement;
        let hasHorizontalScrollContainer = false;

        while (ancestor) {
          const overflowX =
            document.defaultView?.getComputedStyle(ancestor).overflowX;
          if (
            (overflowX === "auto" || overflowX === "scroll") &&
            ancestor.scrollWidth > ancestor.clientWidth
          ) {
            hasHorizontalScrollContainer = true;
            break;
          }
          ancestor = ancestor.parentElement;
        }

        return {
          scrollWidth: table.scrollWidth,
          viewportWidth,
          hasHorizontalScrollContainer,
        };
      }),
    );
    // Check whether the selected content is visible, clipped, or outside the screen.
    const contentVisible = await content.isVisible();
    const contentBounds = await content.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const document = element.ownerDocument;
      return {
        left: rect.left,
        right: rect.right,
        viewportWidth: document.documentElement.clientWidth,
        clipped: element.scrollWidth > element.clientWidth,
      };
    });
    // Record whether the requested controls and the Close button are available.
    const controls = await Promise.all(
      (options.controls ?? []).map(async ({ name, locator }) => ({
        name,
        visible: await locator.isVisible(),
      })),
    );
    const closeButton = trackerFrame
      .getByRole("button", { name: "Close" })
      .first();
    const closeVisible = await closeButton.isVisible();
    const closeEnabled = closeVisible && (await closeButton.isEnabled());
    const widthIssues: string[] = [];

    // Convert the measurements into readable issue messages for this width.
    if (pageMetrics.contentWidth > pageMetrics.viewportWidth) {
      widthIssues.push("Page has horizontal overflow.");
    }
    if (trackerMetrics.contentWidth > trackerMetrics.viewportWidth) {
      widthIssues.push("LOT Tracker has horizontal overflow.");
    }
    if (!contentVisible) {
      widthIssues.push(`${section} content is not visible.`);
    }
    if (
      contentBounds.left < 0 ||
      contentBounds.right > contentBounds.viewportWidth ||
      contentBounds.clipped
    ) {
      widthIssues.push(`${section} content is clipped or outside the viewport.`);
    }
    for (const control of controls) {
      if (!control.visible) {
        widthIssues.push(`${control.name} control is not visible.`);
      }
    }
    if (options.requireClose && (!closeVisible || !closeEnabled)) {
      widthIssues.push("The Close control is not visible and enabled.");
    }
    if (options.requireTable && tables.length === 0) {
      widthIssues.push("The LOT Tracker table is missing.");
    }
    if (
      tables.some(
        (table) =>
          table.scrollWidth > table.viewportWidth &&
          !table.hasHorizontalScrollContainer,
      )
    ) {
      widthIssues.push(
        "An overflowing table has no horizontal scroll container.",
      );
    }

    results.push({
      section,
      width,
      pageMetrics,
      trackerMetrics,
      contentVisible,
      contentBounds,
      controls,
      closeVisible,
      closeEnabled,
      tables,
      issues: widthIssues,
    });
  }

  return results;
}

// Check lot 4ULA and the 8LOTs section at every width, then report layout issues.
test("LOT Tracker is responsive for LOT 4ULA and the 8LOTs section", async ({
  page,
}, testInfo) => {
  test.setTimeout(240000);

  // Load the QA credentials before signing in to Appraisal Boss.
  const username = process.env.QA_USERNAME;
  const password = process.env.QA_PASSWORD;

  if (!username || !password) {
    throw new Error("Add QA_USERNAME and QA_PASSWORD to the root .env file.");
  }

  // Sign in, select Appraisal Boss, and open LOT Tracker.
  await page.goto(APP_URL);
  await page.getByRole("textbox", { name: "Username" }).click();
  await page.getByRole("textbox", { name: "Username" }).fill("");
  await page.getByRole("textbox", { name: "Username" }).click();
  await page.getByRole("textbox", { name: "Username" }).fill(username);
  await page.getByRole("textbox", { name: "Username" }).press("Tab");
  await page.getByRole("textbox", { name: "UserPasswordname" }).fill(password);
  await page.getByRole("button", { name: "Log in " }).click();
  await page.getByText("Appraisal Boss").click();
  await page.getByRole("link", { name: "LOT Tracker" }).click();

  // Find the AB-221 card in the tracker and open its lots for sale.
  const trackerFrame = page.frameLocator("#iframenextjs");
  const lotForSaleCard = trackerFrame
    .locator("div.cursor-pointer")
    .filter({ has: trackerFrame.getByText("AB-221", { exact: true }) });
  const lotCount = lotForSaleCard.getByText(/^\d+$/).first();
  await expect(lotCount).toBeVisible({ timeout: UI_TIMEOUT });
  await lotCount.click({ timeout: UI_TIMEOUT });
  await trackerFrame.getByRole("dialog", { name: "LOTs For Sale" }).click();

  // Open lot 4ULA and wait for its transaction summary.
  const lot4ula = trackerFrame.getByRole("cell", { name: /4ULA/ });
  await expect(lot4ula).toBeVisible();
  await lot4ula.click();

  const lotSummary = trackerFrame.getByText(/Transaction Summary/);
  await expect(lotSummary).toBeVisible({ timeout: UI_TIMEOUT });
  // Run the screen-width checks for the lot summary.
  const viewportResults = await checkResponsiveViewports(
    page,
    trackerFrame,
    testInfo,
    "LOT 4ULA",
    "lot-4ula",
    lotSummary,
    { requireClose: true, requireTable: true },
  );

  // Attach the lot-specific measurements as a JSON report for troubleshooting.
  const lot4ulaReportPath = testInfo.outputPath(
    "lot-4ula-responsive-layout-report.json",
  );
  await writeFile(lot4ulaReportPath, JSON.stringify(viewportResults, null, 2));
  await testInfo.attach("lot-4ula-responsive-layout-report", {
    path: lot4ulaReportPath,
    contentType: "application/json",
  });

  await page.getByRole("link", { name: "LOT Tracker" }).click();
  // Open the 8LOTs section after returning to the tracker.
  const eightLotsSection = page
    .locator("#iframenextjs")
    .contentFrame()
    .locator("div")
    .filter({ hasText: "8LOTs" })
    .nth(5);
  await expect(eightLotsSection).toBeVisible({ timeout: UI_TIMEOUT });
  await eightLotsSection.click({ timeout: UI_TIMEOUT });

  // Repeat the screen-width checks for the 8LOTs section.
  const eightLotsResults = await checkResponsiveViewports(
    page,
    trackerFrame,
    testInfo,
    "8LOTs section",
    "8-lots",
    eightLotsSection,
    { requireClose: true, requireTable: true },
  );

  // Combine both sections into one report before checking the collected issues.
  const allResults = [...viewportResults, ...eightLotsResults];
  const reportPath = testInfo.outputPath("responsive-layout-report.json");
  await writeFile(reportPath, JSON.stringify(allResults, null, 2));
  await testInfo.attach("responsive-layout-report", {
    path: reportPath,
    contentType: "application/json",
  });

  await page
    .locator("#iframenextjs")
    .contentFrame()
    .getByRole("button", { name: "Close" })
    .click();

  // Fail with every detected issue so the report identifies all affected widths.
  expect(
    allResults.flatMap((result) =>
      result.issues.map((issue) => `${result.section} at ${result.width}px: ${issue}`),
    ),
    "Responsive layout issues were found. See the attached report.",
  ).toEqual([]);
});
