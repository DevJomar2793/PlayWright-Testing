import { expect, test } from "@playwright/test";

const LANDING_PAGE_URL = "https://cdb.dev.ckt.ph/";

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

type Box = { x: number; y: number; width: number; height: number };

// Return true when two element rectangles cover some of the same space.
function boxesOverlap(first: Box, second: Box): boolean {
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
  // Check the public page's key elements, positions, and width at each screen size.
  test(`CDB landing page is responsive at ${viewport.name}`, async ({
    page,
  }, testInfo) => {
    // Procedure 1: Load the landing page at the target viewport.
    await page.setViewportSize({
      width: viewport.width,
      height: viewport.height,
    });
    await page.goto(LANDING_PAGE_URL, { waitUntil: "domcontentloaded" });
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    await expect(page).toHaveTitle("SCA Contact Database");

    const brandLink = page
      .getByRole("link", {
        name: "SCA Contact Database home",
        exact: true,
      })
      .first();
    const logo = page.locator("header img").first();
    await expect(brandLink).toBeVisible();
    await expect(logo).toBeVisible();
    await logo.evaluate(async (image) => {
      if (!(image instanceof HTMLImageElement)) {
        throw new Error("The header logo is not an image.");
      }
      await image.decode();
    });

    // Procedure 2: Verify the navigation, hero, feature sections, and primary actions.
    const homeLink = page.getByRole("link", {
      name: "Home",
      exact: true,
    });
    const loginLink = page.getByRole("link", {
      name: "Log in",
      exact: true,
    });
    const heroHeading = page.getByRole("heading", {
      name: /Good connections\.\s*Great follow-ups\./,
    });
    const workspaceLink = page
      .getByRole("link", { name: "Open your workspace", exact: true })
      .first();
    const howItWorksLink = page.getByRole("link", {
      name: "See how it works",
      exact: true,
    });

    await expect(page.getByRole("main")).toBeVisible();
    await expect(homeLink).toBeVisible();
    await expect(loginLink).toBeVisible();
    await expect(heroHeading).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Your attendees.", exact: true }),
    ).toBeVisible();
    await expect(workspaceLink).toBeVisible();
    await expect(howItWorksLink).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: "Small details. Stronger connections.",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Behind every email/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Less busywork. More possibility." }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: /Your next great conversation starts with a little hello/,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Back to top", exact: true }),
    ).toBeVisible();

    // Procedure 3: Check key controls stay within the viewport and do not overlap.
    const keyControls = [
      { name: "Brand link", locator: brandLink },
      { name: "Home link", locator: homeLink },
      { name: "Log in link", locator: loginLink },
      { name: "Workspace link", locator: workspaceLink },
      { name: "How it works link", locator: howItWorksLink },
    ];
    const controlBoxes = await Promise.all(
      keyControls.map(({ locator }) => locator.boundingBox()),
    );

    controlBoxes.forEach((box, index) => {
      const control = keyControls[index];
      if (!box || !control) {
        throw new Error(
          "A visible navigation or hero control has no bounding box.",
        );
      }
      expect(
        box.x,
        `${control.name} should not extend past the left viewport edge`,
      ).toBeGreaterThanOrEqual(0);
      expect(
        box.x + box.width,
        `${control.name} should not extend past the right viewport edge`,
      ).toBeLessThanOrEqual(viewport.width);
    });

    const heroHeadingBox = await heroHeading.boundingBox();
    const workspaceBox = await workspaceLink.boundingBox();
    const howItWorksBox = await howItWorksLink.boundingBox();
    if (!heroHeadingBox || !workspaceBox || !howItWorksBox) {
      throw new Error("A visible hero element has no bounding box.");
    }
    expect(boxesOverlap(heroHeadingBox, workspaceBox)).toBe(false);
    expect(boxesOverlap(workspaceBox, howItWorksBox)).toBe(false);

    // Procedure 4: Detect horizontal page overflow without rejecting expected vertical scrolling.
    const pageMetrics = await page.evaluate(() => ({
      viewportWidth: document.documentElement.clientWidth,
      documentWidth: document.documentElement.scrollWidth,
      bodyWidth: document.body.scrollWidth,
    }));
    expect(
      pageMetrics.documentWidth,
      `Document overflows horizontally at ${viewport.width}px`,
    ).toBeLessThanOrEqual(pageMetrics.viewportWidth);
    expect(pageMetrics.bodyWidth).toBeLessThanOrEqual(
      pageMetrics.viewportWidth,
    );

    // Procedure 5: Save a full-page screenshot for visual review and evidence.
    const screenshot = await page.screenshot({
      path: testInfo.outputPath(`cdb-landing-${viewport.name}.png`),
      fullPage: true,
    });
    await testInfo.attach("responsive-landing-page", {
      body: screenshot,
      contentType: "image/png",
    });
  });
}
