import { expect, test, type Page, type Locator, type TestInfo } from "@playwright/test";

const HOME_URL = "https://cdb.dev.ckt.ph/";
const UI_TIMEOUT = 15000;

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
  page.on("requestfailed", request => state.failures.push({ path: new URL(request.url()).pathname, error: request.failure()?.errorText }));
  page.on("response", response => { if (response.status() >= 400) state.failures.push({ path: new URL(response.url()).pathname, status: response.status() }); });
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/api/contacts") && ["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) state.writes++;
  });
});

async function screenshot(page: Page, info: TestInfo, state: string) {
  const size = page.viewportSize()!;
  const name = `cdb-attendees-${size.width}x${size.height}-${state}`;
  await info.attach(name, { body: await page.screenshot({ path: info.outputPath(name + ".png"), fullPage: true, animations: "disabled", timeout: 10000, mask: [page.locator("input,tbody"), page.getByRole("menu")] }), contentType: "image/png" });
}

// Measure related controls only; the table and offscreen navigation scroll intentionally.
async function checkControls(page: Page, info: TestInfo, scope: Locator, state: string) {
  const measurements = await scope.locator('input:not([type="hidden"]), select, button, h1, h2, label').evaluateAll(elements => {
    const viewport = document.documentElement.clientWidth;
    const controls = elements.filter(e => {
      const b = e.getBoundingClientRect();
      return b.width > 1 && b.height > 1 && getComputedStyle(e).visibility !== "hidden" && !e.closest('table,[aria-hidden="true"]');
    });
    const bounds = controls.map((element, index) => {
      const b = element.getBoundingClientRect();
      return { element, index, tag: element.tagName, left: b.left, right: b.right, top: b.top, bottom: b.bottom };
    });
    const issues: string[] = [];
    for (const b of bounds) {
      if (b.left < -1 || b.right > viewport + 1) issues.push(`${b.tag} ${b.index} exceeds the horizontal viewport`);
      // Only functional labels/headings are checked; editable values may scroll normally.
      if (b.element.matches("label,h1,h2,button") && (b.element.scrollWidth > b.element.clientWidth + 1 || b.element.scrollHeight > b.element.clientHeight + 1)) issues.push(`${b.tag} ${b.index} clips its label`);
    }
    const interactive = bounds.filter(b => b.element.matches("input,select,button"));
    for (let i = 0; i < interactive.length; i++) for (let j = i + 1; j < interactive.length; j++) {
      const a = interactive[i], b = interactive[j];
      if (a.element.contains(b.element) || b.element.contains(a.element)) continue;
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) issues.push(`Controls ${a.index} and ${b.index} overlap`);
    }
    return { viewport, bounds: bounds.map(({ element, ...b }) => b), issues };
  });
  await info.attach(state + "-control-measurements", { body: JSON.stringify(measurements, null, 2), contentType: "application/json" });
  expect.soft(measurements.issues, state + ": functional controls fit without overlap").toEqual([]);
}

// Keep credentials and authenticated traffic out of traces.
test.use({ trace: "off", video: "off", storageState: { cookies: [], origins: [] } });

// Sign in with the QA account and wait for authenticated navigation to appear.
async function signIn(page: Page) {
  const username = process.env.QACDB_USERNAME;
  const password = process.env.QACDB_PASSWORD;

  if (!username || !password) {
    throw new Error(
      "Add QACDB_USERNAME and QACDB_PASSWORD to the root .env file.",
    );
  }

  await page.goto(HOME_URL, { waitUntil: "domcontentloaded" });
  await page.getByRole("link", { name: "Log in", exact: true }).click();
  await page.waitForURL("**/login", { waitUntil: "load" });

  const emailInput = page.getByRole("textbox", {
    name: "Email address",
    exact: true,
  });
  const passwordInput = page.getByRole("textbox", {
    name: "Password",
    exact: true,
  });
  await expect(emailInput).toBeVisible();
  await emailInput.fill(username);
  await passwordInput.fill(password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();

  await expect(
    page.getByRole("link", { name: "Attendees", exact: true }),
  ).toBeVisible({ timeout: UI_TIMEOUT });
}

// Attach a screenshot when a test ends with an unexpected result.
test.afterEach(async ({ page }, testInfo) => {
  const state = diagnostics.get(page);
  await testInfo.attach("readiness-and-network", { body: JSON.stringify(state, null, 2), contentType: "application/json" });
  if (!state?.loaded && testInfo.status !== testInfo.expectedStatus) testInfo.annotations.push({ type: "blocked-coverage", description: "Authentication or attendee data readiness failed; dependent UI checks could not finish." });
  if (testInfo.status !== testInfo.expectedStatus) {
    try { await screenshot(page, testInfo, state?.loaded ? "layout-or-interaction-failure" : "readiness-failure"); }
    catch { console.info("Screenshot unavailable; preserving the original failure."); }
  }
});

for (const viewport of VIEWPORTS) {
  test.describe(viewport.name, () => {
    test.use({ isMobile: viewport.width < 768, hasTouch: viewport.width <= 1024 });
  // Check the attendee table, navigation, and add dialog without saving a record.
  test(`CDB attendee directory is usable at ${viewport.name}`, async ({
    page,
  }, testInfo) => {
    // Procedure 0: Preserve login and mobile navigation before opening Attendees.
    await test.step("0. Sign in and open Attendees", async () => {
    await page.setViewportSize({
      width: viewport.width,
      height: viewport.height,
    });
    await signIn(page);

    // Open the navigation menu on mobile before selecting Attendees.
    if (viewport.width < 768) {
      await page
        .getByRole("button", { name: "Open navigation", exact: true })
        .click();
    }

    const pending = page.waitForResponse(response => response.request().method() === "GET" && new URL(response.url()).pathname === "/api/contacts")
      .then(async response => ({ response, bytes: await response.body() }));
    const [, { response, bytes }] = await Promise.all([page.getByRole("link", { name: "Attendees", exact: true }).click(), pending]);
    await testInfo.attach("attendees-get", { body: JSON.stringify({ endpoint: "/api/contacts", method: response.request().method(), status: response.status() }), contentType: "application/json" });
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"] ?? "").toMatch(/^application\/json(?:;|$)/i);
    const body = JSON.parse(bytes.toString("utf8"));
    expect(Array.isArray(body.contacts), "Attendee data must contain records").toBe(true);
    expect(body.contacts.length, "Test-data precondition: existing attendees are required for table and Edit checks").toBeGreaterThan(0);
    await page.evaluate(() => document.fonts.ready);
    });

    const main = page.getByRole("main");
    const sidebar = page
      .getByRole("complementary")
      .filter({ has: page.getByRole("navigation", { name: "Main navigation" }) });
    const database = page.getByRole("region", {
      name: "Attendee database",
    });

    // Procedure 1: Wait for the attendee directory and its data to load.
    await test.step("1. Verify directory data", async () => {
      await expect(
        page.getByRole("heading", { name: "Attendees", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText(/Showing \d+.* of \d+ attendees/),
      ).toBeVisible({ timeout: UI_TIMEOUT });
      await expect(page.getByText("Total attendees", { exact: true })).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "All attendees", exact: true }),
      ).toBeVisible();
      diagnostics.get(page)!.loaded = true;
    });

    // Procedure 2: Check the directory controls and table content.
    const { table } = await test.step("2. Verify controls and table", async () => {
      await expect(
        page.getByPlaceholder(/Search names, email, location, tradeshow/i),
      ).toBeVisible();
      const tradeshowFilter = page.getByRole("combobox", {
        name: "Filter by tradeshow",
      });
      await expect(tradeshowFilter).toBeVisible();

      const table = database.locator("table").first();
      await expect(table.getByRole("columnheader", { name: "First name" })).toBeVisible();
      await expect(table.getByRole("columnheader", { name: "Last name" })).toBeVisible();
      await expect(table.getByRole("columnheader", { name: "Email" })).toBeVisible();
      await expect(table.getByRole("columnheader", { name: "Actions" })).toBeVisible();
      const firstAttendeeRow = table.locator("tbody tr").first();
      await expect(firstAttendeeRow).toBeVisible();
      await expect(firstAttendeeRow.getByRole("button").first()).toBeVisible();
      await checkControls(page, testInfo, main, "directory");
      return { table };
    });

    // Procedure 3: Confirm the table can scroll without widening the page.
    await test.step("3. Check page bounds and table scrolling", async () => {
      const pageWidths = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        document: document.documentElement.scrollWidth,
        body: document.body.scrollWidth,
      }));
      expect(pageWidths.document).toBeLessThanOrEqual(pageWidths.viewport);
      expect(pageWidths.body).toBeLessThanOrEqual(pageWidths.viewport);

      const tableScroll = await table.evaluate((element) => {
        const scroller = element.parentElement;
        if (!scroller) {
          throw new Error("The attendee table has no scroll container.");
        }

        return {
          clientWidth: scroller.clientWidth,
          scrollWidth: scroller.scrollWidth,
          overflowX: getComputedStyle(scroller).overflowX,
        };
      });
      if (tableScroll.scrollWidth > tableScroll.clientWidth) {
        expect(tableScroll.overflowX).toMatch(/auto|scroll/);
        await table.evaluate(element => { element.parentElement!.scrollLeft = element.parentElement!.scrollWidth; });
        await expect.poll(() => table.evaluate(element => element.parentElement!.scrollLeft), { message: "Table columns can be reached through intentional horizontal scrolling" }).toBeGreaterThan(0);
        const actions = await table.locator("tbody tr").first().getByRole("button").first().boundingBox();
        expect.soft(actions, "Row actions are reachable at the table's right edge").not.toBeNull();
        if (actions) expect.soft(actions.x + actions.width).toBeLessThanOrEqual(pageWidths.viewport + 1);
        await table.evaluate(element => { element.parentElement!.scrollLeft = 0; });
      }
      await testInfo.attach("page-and-table-widths", { body: JSON.stringify({ pageWidths, tableScroll }), contentType: "application/json" });

      // Check the main content width and the sidebar's position at this screen size.
      const [mainBox, sidebarBox] = await Promise.all([
        main.boundingBox(),
        sidebar.boundingBox(),
      ]);
      expect(mainBox, "Main content should have a bounding box").not.toBeNull();
      expect(sidebarBox, "Navigation sidebar should have a bounding box").not.toBeNull();
      if (!mainBox || !sidebarBox) {
        throw new Error("A visible page region has no bounding box.");
      }
      expect(mainBox.x).toBeGreaterThanOrEqual(0);
      expect(mainBox.x + mainBox.width).toBeLessThanOrEqual(viewport.width + 1);
      if (viewport.width < 768) {
        await expect.poll(async () => {
          const box = await sidebar.boundingBox();
          return box ? box.x + box.width : Infinity;
        }, { message: "Mobile sidebar finishes closing before checking content bounds" }).toBeLessThanOrEqual(1);
        expect(mainBox.x).toBe(0);
      } else {
        expect(sidebarBox.x + sidebarBox.width).toBeLessThanOrEqual(
          mainBox.x + 1,
        );
      }
    });

    // Procedure 4: Verify the add-attendee dialog fits and remains scrollable.
    await test.step("4. Check add-attendee dialog", async () => {
      await screenshot(page, testInfo, "directory");
      await page.getByRole("button", { name: "Add attendee", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "Add attendee" });
      await expect(dialog).toBeVisible();
      await checkControls(page, testInfo, dialog, "add-dialog");

      for (const field of [
        "First name",
        "Last name",
        "Email",
        "Company",
        "City",
        "State",
        "Country",
      ]) {
        await expect(dialog.getByLabel(field)).toBeVisible();
      }

      const dialogBox = await dialog.boundingBox();
      expect(dialogBox, "Add attendee dialog should have a bounding box").not.toBeNull();
      if (!dialogBox) {
        throw new Error("The visible add-attendee dialog has no bounding box.");
      }
      expect(dialogBox.x).toBeGreaterThanOrEqual(0);
      expect(dialogBox.y).toBeGreaterThanOrEqual(0);
      expect(dialogBox.x + dialogBox.width).toBeLessThanOrEqual(
        viewport.width + 1,
      );
      expect(dialogBox.y + dialogBox.height).toBeLessThanOrEqual(
        viewport.height + 1,
      );

      // A dialog taller than its visible area must allow vertical scrolling.
      const dialogScroll = await dialog.evaluate((element) => ({
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight,
        overflowY: getComputedStyle(element).overflowY,
      }));
      if (dialogScroll.scrollHeight > dialogScroll.clientHeight) {
        expect(dialogScroll.overflowY).toMatch(/auto|scroll/);
      }

      const submitButton = dialog.getByRole("button", {
        name: "Add attendee",
        exact: true,
      });
      // Scroll to the submit button and check that it can be reached in the viewport.
      await submitButton.scrollIntoViewIfNeeded();
      const submitBox = await submitButton.boundingBox();
      expect(submitBox, "Add attendee button should have a bounding box").not.toBeNull();
      if (!submitBox) {
        throw new Error("The add-attendee button has no bounding box.");
      }
      expect(submitBox.x).toBeGreaterThanOrEqual(0);
      expect(submitBox.y).toBeGreaterThanOrEqual(0);
      expect(submitBox.x + submitBox.width).toBeLessThanOrEqual(
        viewport.width + 1,
      );
      expect(submitBox.y + submitBox.height).toBeLessThanOrEqual(
        viewport.height + 1,
      );

      await screenshot(page, testInfo, "add-dialog");
      // Close the dialog without submitting or creating an attendee.
      await dialog.getByRole("button", { name: "Close dialog", exact: true }).click();
      await expect(dialog).toBeHidden();
    });

    // Procedure 5: Open the existing Edit form and close it without changing data.
    await test.step("5. Check Edit attendee layout without saving", async () => {
      await table.evaluate(element => { element.parentElement!.scrollLeft = element.parentElement!.scrollWidth; });
      await table.locator("tbody tr").first().getByRole("button").filter({ hasText: /^Edit$/ }).click();
      const dialog = page.getByRole("dialog", { name: "Edit attendee", exact: true });
      await expect(dialog).toBeVisible();
      await checkControls(page, testInfo, dialog, "edit-dialog");
      for (const field of ["First name", "Last name", "Email", "Company", "City", "State", "Country"]) {
        const input = dialog.getByLabel(field);
        await input.scrollIntoViewIfNeeded();
        await expect(input).toBeVisible();
        await expect(input).toBeEnabled();
      }
      const save = dialog.getByRole("button", { name: "Save changes", exact: true });
      await save.scrollIntoViewIfNeeded();
      await expect(save).toBeInViewport();
      const box = await dialog.boundingBox();
      expect.soft(box).not.toBeNull();
      if (box) {
        expect.soft(box.x).toBeGreaterThanOrEqual(-1);
        expect.soft(box.y).toBeGreaterThanOrEqual(-1);
        expect.soft(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
        expect.soft(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
      }
      await screenshot(page, testInfo, "edit-dialog");
      await dialog.getByRole("button", { name: "Close dialog", exact: true }).click();
      await expect(dialog).toBeHidden();
      expect(diagnostics.get(page)!.writes, "UI inspection must not change attendee records").toBe(0);
    });

  });
  });
}
