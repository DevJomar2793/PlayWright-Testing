import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

// Shared application URL and maximum wait for asynchronous UI updates.
const BASE_URL = "https://cdb.dev.ckt.ph/";
const UI_TIMEOUT = 15000;
// Run the same scenario at each desktop, tablet, and mobile size.
const VIEWPORTS = [
  { name: "mobile-320", width: 320, height: 568 },
  { name: "mobile-375", width: 375, height: 812 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "mobile-425", width: 425, height: 915 },
  { name: "tablet-576", width: 576, height: 900 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "mobile-landscape-844", width: 844, height: 390 },
  { name: "desktop-1024", width: 1024, height: 768 },
  { name: "desktop-1280", width: 1280, height: 800 },
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "desktop-1920", width: 1920, height: 1080 },
] as const;

const diagnostics = new WeakMap<Page, { loaded: boolean; writes: number; failures: { path: string; status?: number; error?: string }[] }>();
test.beforeEach(async ({ page }) => {
  const state = { loaded: false, writes: 0, failures: [] as { path: string; status?: number; error?: string }[] };
  diagnostics.set(page, state);
  page.on("request", request => {
    if (/^\/api\/(companies|media)(?:\/|$)/.test(new URL(request.url()).pathname) && ["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) state.writes++;
  });
  page.on("requestfailed", request => state.failures.push({ path: new URL(request.url()).pathname, error: request.failure()?.errorText }));
  page.on("response", response => { if (response.status() >= 400) state.failures.push({ path: new URL(response.url()).pathname, status: response.status() }); });
});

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
  await page.goto(new URL("login", BASE_URL).href, { waitUntil: "load" });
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
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("This test requires a configured viewport.");
  // Wait for dialog transitions without allowing persistent clipped edges.
  await expect.poll(async () => {
    const box = await locator.boundingBox();
    const usableWidth = await page.evaluate(() => document.documentElement.clientWidth);
    return !!box && box.x >= -1 && box.y >= -1 && box.x + box.width <= usableWidth + 1 && box.y + box.height <= viewport.height + 1;
  }, { message: `${label}: all edges fit the visible viewport` }).toBe(true);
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
  const size = page.viewportSize()!;
  const filename = `cdb-companies-${size.width}x${size.height}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const dialogs = page.getByRole("dialog");
  const inputs = await dialogs.count() ? dialogs.last().locator("input") : page.locator("input");
  await testInfo.attach(filename, {
    body: await page.screenshot({ path: testInfo.outputPath(filename + ".png"), fullPage, animations: "disabled", timeout: 10000, mask: [inputs, page.getByRole("menu")] }),
    contentType: "image/png",
  });
}

// Controls inside a vertically scrollable modal need to be reachable, not visible together.
async function inspectCompanyDialog(page: Page, info: TestInfo, title: "Add company" | "Edit company", submitName: string) {
  const dialog = page.getByRole("dialog", { name: title, exact: true });
  await expectWithinViewport(dialog, page, title);
  const scroll = await dialog.evaluate(e => ({ clientHeight: e.clientHeight, scrollHeight: e.scrollHeight, overflowY: getComputedStyle(e).overflowY }));
  if (scroll.scrollHeight > scroll.clientHeight + 1) expect(scroll.overflowY, "Tall company dialogs allow intentional vertical scrolling").toMatch(/auto|scroll/);
  const controls = [dialog.getByRole("textbox", { name: "Company name", exact: true }), dialog.getByRole("button", { name: "Media Library", exact: true }), dialog.getByRole("button", { name: "Cancel", exact: true }), dialog.getByRole("button", { name: submitName, exact: true })];
  for (const [index, control] of controls.entries()) {
    await control.scrollIntoViewIfNeeded();
    await expectWithinViewport(control, page, `${title} control ${index + 1}`);
  }
  await info.attach(title + "-scroll-measurements", { body: JSON.stringify(scroll), contentType: "application/json" });
  await expectNoHorizontalOverflow(page);
  await attachScreenshot(page, info, title, false);
  return dialog;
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
      await test.step("2. Sign in and open the companies directory", async () => {
        await signIn(page);
        // Expand the responsive menu when its toggle is displayed.
        const openNavigation = page.getByRole("button", { name: "Open navigation", exact: true });
        if (await openNavigation.isVisible()) {
          await openNavigation.click();
        }
        // Select the Companies link and confirm the directory route.
        const pending = page.waitForResponse(response => {
          const url = new URL(response.url());
          return response.request().method() === "GET" && url.origin === new URL(BASE_URL).origin && url.pathname === "/api/companies";
        }).then(async response => ({ response, bytes: await response.body() }));
        const [, { response, bytes }] = await Promise.all([
          page.getByRole("navigation", { name: "Main navigation", exact: true }).getByRole("link", { name: "Companies", exact: true }).click(), pending,
        ]);
        const metadata = { method: response.request().method(), endpoint: "/api/companies", query: [...new URL(response.url()).searchParams], status: response.status() };
        await testInfo.attach("companies-get", { body: JSON.stringify(metadata), contentType: "application/json" });
        expect(metadata.status).toBe(200);
        expect(metadata.query).toEqual([["q", ""]]);
        expect(response.headers()["content-type"] ?? "").toMatch(/^application\/json(?:;|$)/i);
        const body = JSON.parse(bytes.toString("utf8"));
        expect(Array.isArray(body.companies), "GET returns detailed company records").toBe(true);
        expect(body.companies.length, "Test-data precondition: at least one existing company is required").toBeGreaterThan(0);
        await expect(page).toHaveURL(/\/companies\/?$/);
        if (viewport.width < 768) {
          const sidebar = page.getByRole("complementary").filter({ has: page.getByRole("navigation", { name: "Main navigation", exact: true }) });
          await expect.poll(async () => { const box = await sidebar.boundingBox(); return box ? box.x + box.width : Infinity; }, { message: "Mobile navigation finishes closing before layout checks" }).toBeLessThanOrEqual(1);
        }
        await page.evaluate(() => document.fonts.ready);
      });

      // Scope locators to the main content and directory to avoid ambiguous matches.
      const main = page.getByRole("main");
      const directory = main.getByRole("region", { name: "Company directory", exact: true });
      const addCompany = main.getByRole("button", { name: "Add company", exact: true });
      const sortSelect = directory.getByRole("combobox", { name: "Sort companies", exact: true });
      const companyNames = directory.getByRole("article").getByRole("heading", { level: 3 });

      // Procedure 3: Verify headings, loaded records, controls, and page width.
      await test.step("3. Wait for loaded directory content", async () => {
        await expect(main.getByRole("heading", { name: "Companies", exact: true })).toBeVisible();
        await expect(directory.getByRole("heading", { name: "Your company directory", exact: true })).toBeVisible();
        // Wait for data loading to finish before checking company records.
        await expect(addCompany).toBeEnabled({ timeout: UI_TIMEOUT });
        await expect(directory.getByRole("status")).toBeHidden({ timeout: UI_TIMEOUT });
        // This scenario needs populated data to exercise sorting and pagination.
        await expect(companyNames.first(), "The QA directory needs at least one company").toBeVisible({ timeout: UI_TIMEOUT });
        await expect(sortSelect).toBeVisible();
        await expect(sortSelect).toBeEnabled();
        await expect(directory.getByRole("textbox", { name: "Search companies", exact: true })).toBeEnabled();
        diagnostics.get(page)!.loaded = true;
        // Accept the current record count instead of assuming eight companies.
        await expect(directory.getByText(/Showing\s+\d+\s*[–-]\s*\d+\s+of\s+\d+\s+companies/)).toBeVisible();
        await expectNoHorizontalOverflow(page);
        const textMeasurements = await main.locator("h1, h2, h3, p, button").evaluateAll(elements =>
          elements.filter(element => {
            const style = getComputedStyle(element);
            return element.getBoundingClientRect().width > 0 && style.visibility !== "hidden" &&
              ((element.scrollWidth > element.clientWidth + 1 && /hidden|clip/.test(style.overflowX)) ||
               (element.scrollHeight > element.clientHeight + 1 && /hidden|clip/.test(style.overflowY)));
          }).map(element => {
            const style = getComputedStyle(element);
            return { tag: element.tagName, intentional: style.textOverflow === "ellipsis" || Number.parseInt(style.webkitLineClamp) > 0 };
          })
        );
        await testInfo.attach("text-layout", { body: JSON.stringify(textMeasurements), contentType: "application/json" });
        expect.soft(textMeasurements.filter(e => !e.intentional), "Visible directory text must not be unintentionally clipped").toEqual([]);
        const cardBoxes = await directory.getByRole("article").evaluateAll(elements =>
          elements.map(element => element.getBoundingClientRect().toJSON())
        );
        const usableWidth = await page.evaluate(() => document.documentElement.clientWidth);
        for (let i = 0; i < cardBoxes.length; i++) {
          expect.soft(cardBoxes[i].left, "Company cards stay inside the page").toBeGreaterThanOrEqual(-1);
          expect.soft(cardBoxes[i].right, "Company cards stay inside the page").toBeLessThanOrEqual(usableWidth + 1);
          for (let j = i + 1; j < cardBoxes.length; j++) {
            const a = cardBoxes[i], b = cardBoxes[j];
            const overlap = a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
            expect.soft(overlap, "Company cards must not overlap").toBe(false);
          }
        }
        const images = directory.getByRole("article").locator("img");
        for (const image of await images.all()) {
          await image.scrollIntoViewIfNeeded();
          await expect.poll(() => image.evaluate(e => (e as HTMLImageElement).complete && (e as HTMLImageElement).naturalWidth > 0), { message: "Visible company logos load successfully" }).toBe(true);
        }
        await testInfo.attach("company-card-bounds", { body: JSON.stringify(cardBoxes), contentType: "application/json" });
      });

      // Procedure 4: Inspect the add dialog without creating any company records.
      await test.step("4. Open and close Add company and its logo picker without saving", async () => {
        await addCompany.click();
        const dialog = await inspectCompanyDialog(page, testInfo, "Add company", "Add company");
        await dialog.getByRole("button", { name: "Media Library", exact: true }).click();
        const picker = page.getByRole("dialog", { name: "Choose company logo", exact: true });
        await expect(picker).toBeVisible();
        await expect(picker.getByRole("status")).toBeHidden();
        const firstImage = picker.locator("img").first();
        if (await firstImage.count()) {
          await firstImage.scrollIntoViewIfNeeded();
          try {
            // Validate decoded pixels; a responsive image can render while complete is false.
            await firstImage.evaluate(e => (e as HTMLImageElement).decode());
            await expect.poll(() => firstImage.evaluate(e => (e as HTMLImageElement).naturalWidth), { message: "The first visible media thumbnail has decoded image data" }).toBeGreaterThan(0);
          } finally {
            const state = await firstImage.evaluate(element => {
              const image = element as HTMLImageElement, box = image.getBoundingClientRect();
              return { complete: image.complete, naturalWidth: image.naturalWidth, loading: image.loading, connected: image.isConnected, path: new URL(image.currentSrc || image.src).pathname, bounds: box.toJSON(), displayedImages: Array.from(image.closest('dialog,[role="dialog"]')?.querySelectorAll('img') ?? []).map(i => ({ complete: i.complete, naturalWidth: i.naturalWidth, path: new URL(i.currentSrc || i.src).pathname })) };
            });
            await testInfo.attach("thumbnail-readiness", { body: JSON.stringify(state), contentType: "application/json" });
          }
        }
        await expectWithinViewport(picker, page, "Choose company logo picker");
        const search = picker.getByPlaceholder("Search images…", { exact: true });
        await search.scrollIntoViewIfNeeded();
        await expectWithinViewport(search, page, "Media search");
        await expect(search).toBeEnabled();
        await attachScreenshot(page, testInfo, "logo-picker", false);
        await picker.getByRole("button", { name: "Close dialog", exact: true }).click();
        await expect(picker).toBeHidden();
        await expect(dialog).toBeVisible();
        const close = dialog.getByRole("button", { name: "Close dialog", exact: true });
        await close.scrollIntoViewIfNeeded();
        await expectWithinViewport(close, page, "Close Add company");
        await dialog.getByRole("button", { name: "Close dialog", exact: true }).click();
        await expect(dialog).toBeHidden();
        // Trial click checks that no leftover overlay blocks the directory.
        await addCompany.click({ trial: true });
      });

      // Procedure 5: Check that selecting Z–A changes the visible record order.
      await test.step("5. Sort companies and verify the displayed order", async () => {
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
      await test.step("6. Capture the responsive directory", async () => {
        await page.evaluate(() => window.scrollTo(0, 0));
        await attachScreenshot(page, testInfo, "directory");
      });

      // Procedure 7: Inspect an existing company's Edit form without changing any values.
      await test.step("7. Open and close Edit company without saving", async () => {
        await directory.getByRole("article").first().getByRole("button").filter({ hasText: /^Edit$/ }).click();
        const dialog = await inspectCompanyDialog(page, testInfo, "Edit company", "Save changes");
        const close = dialog.getByRole("button", { name: "Close dialog", exact: true });
        await close.scrollIntoViewIfNeeded();
        await expectWithinViewport(close, page, "Close Edit company");
        await close.click();
        await expect(dialog).toBeHidden();
        await addCompany.click({ trial: true });
        expect(diagnostics.get(page)!.writes, "UI inspection must not save companies or upload media").toBe(0);
      });
    });
    });
  }

  // Procedure 8: Collect safe diagnostics and screenshot evidence on failure.
  test.afterEach(async ({ page }, testInfo) => {
    const state = diagnostics.get(page);
    await testInfo.attach("readiness-and-network", { body: JSON.stringify(state, null, 2), contentType: "application/json" });
    if (!state?.loaded && testInfo.status !== testInfo.expectedStatus) testInfo.annotations.push({ type: "blocked-coverage", description: "Authentication or company data readiness failed; dependent UI checks could not finish." });
    // Skip successful cases and pages that are already closed.
    if (testInfo.status === testInfo.expectedStatus || page.isClosed()) return;
    const url = new URL(page.url());
    // Do not save screenshots of a failed login or its credential-bearing URL.
    if (url.origin !== new URL(BASE_URL).origin || !/^\/(companies|dashboard)\/?$/.test(url.pathname)) return;
    // Capture the authenticated page while preserving the original test error.
    try {
      const errors = testInfo.errors.map(e => e.message ?? "").join(" ");
      const issue = errors.includes("overflow") ? "horizontal-overflow" : errors.includes("clipped") ? "text-clipping" : state?.loaded ? "layout-or-interaction-failure" : "readiness-failure";
      await attachScreenshot(page, testInfo, issue, false);
    } catch {
      // A closing page must not replace the original assertion failure.
    }
  });
});
