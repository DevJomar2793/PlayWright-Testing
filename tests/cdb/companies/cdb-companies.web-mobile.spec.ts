import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

// Shared application URL and maximum wait for asynchronous UI updates.
const BASE_URL = "https://cdb.dev.ckt.ph/";
const UI_TIMEOUT = 15000;
// Run the same scenario at each desktop, tablet, and mobile size.
const VIEWPORTS = [
  { name: "desktop-1920", width: 1920, height: 1080 },
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "desktop-1366", width: 1366, height: 768 },
  { name: "tablet-1024", width: 1024, height: 768 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "mobile-430", width: 430, height: 932 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "mobile-375", width: 375, height: 812 },
] as const;

// The existing CDB sign-in flow can include credentials in its URL.
test.use({ trace: "off", video: "off" });

// Authenticate a fresh browser context before testing the protected directory.
async function signIn(page: Page) {
  // Read existing QA credentials and stop clearly when either value is missing.
  const username = process.env.QACDB_USERNAME;
  const password = process.env.QACDB_PASSWORD;
  if (!username || !password) {
    throw new Error("Set QACDB_USERNAME and QACDB_PASSWORD in the root .env file.");
  }

  // Open the login form and fill its accessible email and password fields.
  await page.goto(new URL("login", BASE_URL).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("textbox", { name: "Email address", exact: true }).fill(username);
  await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
  // Submit the form and wait for the dashboard to confirm authentication.
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/?$/, { timeout: UI_TIMEOUT });
}

// Check all four element edges without scrolling a clipped dialog into place.
async function expectWithinViewport(locator: Locator, page: Page, label: string) {
  // Verify visibility before measuring the element and the current viewport.
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, `${label} should have a bounding box`).not.toBeNull();
  if (!box) throw new Error(`${label} has no bounding box.`);
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("This test requires a configured viewport.");

  // Allow one pixel of browser rounding while rejecting clipped edges.
  expect(box.x, `${label}: left edge`).toBeGreaterThanOrEqual(-1);
  expect(box.y, `${label}: top edge`).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width, `${label}: right edge`).toBeLessThanOrEqual(viewport.width + 1);
  expect(box.y + box.height, `${label}: bottom edge`).toBeLessThanOrEqual(viewport.height + 1);
}

// Retry the width comparison while the page layout settles.
async function expectNoHorizontalOverflow(page: Page) {
  // Measure both document and body widths; normal vertical scrolling is allowed.
  await expect.poll(async () => page.evaluate(() => {
    const viewportWidth = document.documentElement.clientWidth;
    return Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - viewportWidth;
  }), { message: "Document and body should not overflow horizontally" }).toBeLessThanOrEqual(1);
}

// Attach screenshot evidence to this test result for the configured reporter.
async function attachScreenshot(page: Page, testInfo: TestInfo, name: string, fullPage = true) {
  // Wait for fonts to prevent capturing a temporary fallback font.
  await page.evaluate(() => document.fonts.ready);
  // Disable animations for a stable capture; dialogs use viewport-only images.
  await testInfo.attach(name, {
    body: await page.screenshot({ fullPage, animations: "disabled" }),
    contentType: "image/png",
  });
}

test.describe("Companies directory responsive UI", () => {
  // Declare an independent test for every viewport during test collection.
  for (const viewport of VIEWPORTS) {
    test.describe(viewport.name, () => {
    test.use({ isMobile: viewport.width < 768, hasTouch: viewport.width <= 1024 });
    // Check directory layout, the add dialog, and sorting without saving changes.
    test(`renders and supports core actions at ${viewport.name}`, async ({ page }, testInfo) => {
      // Procedure 1: Apply the target screen size before navigating.
      await page.setViewportSize({ width: viewport.width, height: viewport.height });

      // Procedure 2: Authenticate and navigate through the actual workspace menu.
      await test.step("Sign in and open the companies directory", async () => {
        await signIn(page);
        // Expand the responsive menu when its toggle is displayed.
        const openNavigation = page.getByRole("button", { name: "Open navigation", exact: true });
        if (await openNavigation.isVisible()) {
          await openNavigation.click();
        }
        // Select the Companies link and confirm the directory route.
        await page.getByRole("navigation", { name: "Main navigation", exact: true })
          .getByRole("link", { name: "Companies", exact: true }).click();
        await expect(page).toHaveURL(/\/companies\/?$/);
      });

      // Scope locators to the main content and directory to avoid ambiguous matches.
      const main = page.getByRole("main");
      const directory = main.getByRole("region", { name: "Company directory", exact: true });
      const addCompany = main.getByRole("button", { name: "Add company", exact: true });
      const sortSelect = directory.getByRole("combobox", { name: "Sort companies", exact: true });
      const companyNames = directory.getByRole("article").getByRole("heading", { level: 3 });

      // Procedure 3: Verify headings, loaded records, controls, and page width.
      await test.step("Wait for loaded directory content", async () => {
        await expect(main.getByRole("heading", { name: "Companies", exact: true })).toBeVisible();
        await expect(directory.getByRole("heading", { name: "Your company directory", exact: true })).toBeVisible();
        // Wait for data loading to finish before checking company records.
        await expect(addCompany).toBeEnabled({ timeout: UI_TIMEOUT });
        await expect(directory.getByRole("status")).toBeHidden({ timeout: UI_TIMEOUT });
        // This scenario needs populated data to exercise sorting and pagination.
        await expect(companyNames.first(), "The QA directory needs at least one company").toBeVisible({ timeout: UI_TIMEOUT });
        await expect(sortSelect).toBeVisible();
        // Accept the current record count instead of assuming eight companies.
        await expect(directory.getByText(/Showing\s+\d+\s*[–-]\s*\d+\s+of\s+\d+\s+companies/)).toBeVisible();
        await expectNoHorizontalOverflow(page);
        const clippedText = await main.locator("h1, h2, h3, p, button").evaluateAll(elements =>
          elements.filter(element => {
            const style = getComputedStyle(element);
            return element.getBoundingClientRect().width > 0 && style.visibility !== "hidden" &&
              ((element.scrollWidth > element.clientWidth + 1 && /hidden|clip/.test(style.overflowX)) ||
               (element.scrollHeight > element.clientHeight + 1 && /hidden|clip/.test(style.overflowY)));
          }).map(element => ({ tag: element.tagName, text: element.textContent?.trim() }))
        );
        expect(clippedText, "Visible directory text must not be clipped").toEqual([]);
        const cardBoxes = await directory.getByRole("article").evaluateAll(elements =>
          elements.map(element => element.getBoundingClientRect().toJSON())
        );
        for (let i = 0; i < cardBoxes.length; i++) {
          for (let j = i + 1; j < cardBoxes.length; j++) {
            const a = cardBoxes[i], b = cardBoxes[j];
            const overlap = a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
            expect(overlap, "Company cards must not overlap").toBe(false);
          }
        }
      });

      // Procedure 4: Inspect the add dialog without creating any company records.
      await test.step("Open and close the add company dialog without saving", async () => {
        await addCompany.click();
        const dialog = page.getByRole("dialog", { name: "Add company", exact: true });
        // Verify the modal, input, and action buttons fit inside this viewport.
        await expectWithinViewport(dialog, page, "Add company dialog");
        await expectWithinViewport(dialog.getByRole("textbox", { name: "Company name", exact: true }), page, "Company name field");
        await expectWithinViewport(dialog.getByRole("button", { name: "Close dialog", exact: true }), page, "Close dialog button");
        await expectWithinViewport(dialog.getByRole("button", { name: "Cancel", exact: true }), page, "Cancel button");
        await expectWithinViewport(dialog.getByRole("button", { name: "Add company", exact: true }), page, "Submit button");
        await expectNoHorizontalOverflow(page);
        // Capture the open modal, then dismiss it with its close control.
        await attachScreenshot(page, testInfo, `${viewport.name} add company dialog`, false);
        await dialog.getByRole("button", { name: "Close dialog", exact: true }).click();
        await expect(dialog).toBeHidden();
        // Trial click checks that no leftover overlay blocks the directory.
        await addCompany.click({ trial: true });
      });

      // Procedure 5: Check that selecting Z–A changes the visible record order.
      await test.step("Sort companies and verify the displayed order", async () => {
        await sortSelect.selectOption("name-desc");
        await expect(sortSelect).toHaveValue("name-desc");
        // Retry until each adjacent pair of visible names is in descending order.
        await expect.poll(async () => {
          const names = (await companyNames.allTextContents()).map(name => name.trim());
          return names.length > 0 && names.every((name, index) =>
            index === 0 || names[index - 1].localeCompare(name) >= 0);
        }, { message: "Visible company names should be sorted Z–A" }).toBe(true);
        // Confirm pagination remains visible and sorting causes no horizontal overflow.
        await expect(directory.getByRole("button", { name: "Page 1", exact: true })).toBeVisible();
        await expectNoHorizontalOverflow(page);
      });

      // Procedure 6: Return to the top and attach the full directory screenshot.
      await test.step("Capture the responsive directory", async () => {
        await page.evaluate(() => window.scrollTo(0, 0));
        await attachScreenshot(page, testInfo, `${viewport.name} directory`);
      });
    });
    });
  }

  // Procedure 7: Collect safe screenshot evidence when a test fails unexpectedly.
  test.afterEach(async ({ page }, testInfo) => {
    // Skip successful cases and pages that are already closed.
    if (testInfo.status === testInfo.expectedStatus || page.isClosed()) return;
    const url = new URL(page.url());
    // Do not save screenshots of a failed login or its credential-bearing URL.
    if (url.origin !== new URL(BASE_URL).origin || !/^\/(companies|dashboard)\/?$/.test(url.pathname)) return;
    // Capture the authenticated page while preserving the original test error.
    try {
      await attachScreenshot(page, testInfo, "failure screenshot");
    } catch {
      // A closing page must not replace the original assertion failure.
    }
  });
});
