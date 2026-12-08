import { expect, test, type Page } from "@playwright/test";

const HOME_URL = "https://cdb.dev.ckt.ph/";
const UI_TIMEOUT = 15000;

const VIEWPORTS = [
  { name: "desktop-1920", width: 1920, height: 1080 },
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "desktop-1366", width: 1366, height: 768 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "tablet-1024", width: 1024, height: 768 },
  { name: "mobile-375", width: 375, height: 812 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "mobile-430", width: 430, height: 932 },
] as const;

// Sign in with the QA account and wait for the dashboard before checking its layout.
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
  await expect(page).toHaveURL(/\/dashboard\/?$/, { timeout: UI_TIMEOUT });
}

// Return true when two element rectangles cover some of the same space.
function boxesOverlap(
  first: { x: number; y: number; width: number; height: number },
  second: { x: number; y: number; width: number; height: number },
) {
  return (
    first.x < second.x + second.width &&
    first.x + first.width > second.x &&
    first.y < second.y + second.height &&
    first.y + first.height > second.y
  );
}

// Attach a screenshot when a test ends with an unexpected result.
test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status !== testInfo.expectedStatus) {
    await testInfo.attach("failure-screenshot", {
      body: await page.screenshot({ fullPage: true }),
      contentType: "image/png",
    });
  }
});

for (const viewport of VIEWPORTS) {
  // Check dashboard sections, summary cards, and navigation at each screen size.
  test(`CDB dashboard layout is usable at ${viewport.name}`, async ({
    page,
  }, testInfo) => {
    // Set the screen size before signing in and checking the dashboard.
    await page.setViewportSize({
      width: viewport.width,
      height: viewport.height,
    });
    await signIn(page);

    // Locate the page regions and summary cards used by the layout checks.
    const main = page.getByRole("main");
    const sidebar = page
      .getByRole("complementary")
      .filter({ has: page.getByRole("navigation", { name: "Main navigation" }) });
    const totalAttendeesCard = page.getByRole("link", {
      name: /^Total attendees\b/,
    });
    const savedTemplatesCard = page.getByRole("link", {
      name: /^Saved templates\b/,
    });

    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await expect(page.getByText("Total attendees", { exact: true })).toBeVisible({
      timeout: UI_TIMEOUT,
    });
    await expect(totalAttendeesCard).toBeVisible();
    await expect(savedTemplatesCard).toBeVisible();

    // Check that the main dashboard sections are present.
    for (const section of [
      "Email activity",
      "Sender account",
      "Quick actions",
      "Recent templates",
    ]) {
      await expect(
        page.getByRole("heading", { name: section, exact: true }),
      ).toBeVisible();
    }

    // Check the recent-send search, status filter, and activity-period buttons.
    const recentSends = page.getByRole("region", {
      name: /^Recent sends\b/,
    });
    await expect(recentSends).toBeVisible();
    await expect(
      recentSends.getByRole("textbox", { name: "Search recent sends" }),
    ).toBeVisible();
    await expect(
      recentSends.getByRole("combobox", { name: "Filter sends by status" }),
    ).toBeVisible();
    const activityPeriod = page.getByRole("group", {
      name: "Activity period",
    });
    await expect(
      activityPeriod.getByRole("button", { name: "Last 7 days" }),
    ).toBeVisible();
    await expect(
      activityPeriod.getByRole("button", { name: "Last 30 days" }),
    ).toBeVisible();

    // Measure the content and cards to check containment and prevent overlap.
    const [mainBox, sidebarBox, attendeesBox, templatesBox] = await Promise.all([
      main.boundingBox(),
      sidebar.boundingBox(),
      totalAttendeesCard.boundingBox(),
      savedTemplatesCard.boundingBox(),
    ]);

    expect(mainBox, "Main content should have a bounding box").not.toBeNull();
    expect(sidebarBox, "Navigation sidebar should have a bounding box").not.toBeNull();
    expect(attendeesBox, "Attendee card should have a bounding box").not.toBeNull();
    expect(templatesBox, "Template card should have a bounding box").not.toBeNull();

    if (!mainBox || !sidebarBox || !attendeesBox || !templatesBox) {
      throw new Error("A visible dashboard region has no bounding box.");
    }

    expect(mainBox.x).toBeGreaterThanOrEqual(0);
    expect(mainBox.x + mainBox.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(attendeesBox.x).toBeGreaterThanOrEqual(mainBox.x);
    expect(attendeesBox.x + attendeesBox.width).toBeLessThanOrEqual(
      mainBox.x + mainBox.width + 1,
    );
    expect(templatesBox.x).toBeGreaterThanOrEqual(mainBox.x);
    expect(templatesBox.x + templatesBox.width).toBeLessThanOrEqual(
      mainBox.x + mainBox.width + 1,
    );
    expect(boxesOverlap(attendeesBox, templatesBox)).toBe(false);

    // Mobile hides the sidebar off screen; wider layouts keep it beside the content.
    if (viewport.width < 768) {
      await expect(
        page.getByRole("button", { name: "Open navigation", exact: true }),
      ).toBeVisible();
      expect(sidebarBox.x + sidebarBox.width).toBeLessThanOrEqual(1);
      expect(mainBox.x).toBe(0);
    } else {
      expect(sidebarBox.x + sidebarBox.width).toBeLessThanOrEqual(
        mainBox.x + 1,
      );
    }

    // Check that the document and body do not create horizontal page overflow.
    const pageWidths = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
    }));
    expect(pageWidths.document).toBeLessThanOrEqual(pageWidths.viewport);
    expect(pageWidths.body).toBeLessThanOrEqual(pageWidths.viewport);

    // Save the dashboard for visual review at this screen size.
    await page.screenshot({
      path: testInfo.outputPath(`dashboard-${viewport.name}.png`),
      fullPage: true,
    });
  });
}
